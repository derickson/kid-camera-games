import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { JOINT_NAMES, type PlayerFrame, type PlayerSource } from '../types';
import { FacePipeline } from './face';
import { createPlayerFrame } from './frame';
import {
  L_ANKLE, L_HIP, L_SHOULDER, LiftEstimator, Presence, R_ANKLE, R_HIP, R_SHOULDER,
  clamp, damp, inFrame, jointsFromPose, torsoVisible, type Lm,
} from './math';
import { OneEuro } from './oneEuro';

const WASM = '/mediapipe/wasm';
const POSE_MODEL = '/mediapipe/models/pose_landmarker_full.task';
const FACE_MODEL = '/mediapipe/models/face_landmarker.task';
const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
};
/** A frozen video must not keep a child "present". */
const STALE_MS = 600;

export type CameraSource = PlayerSource & {
  video: HTMLVideoElement;
  debug(): { poseMs: number; faceMs: number; faceFound: boolean };
};

type Fileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
type Delegate = 'GPU' | 'CPU';

const createPose = (files: Fileset, delegate: Delegate) =>
  PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: POSE_MODEL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });

const createFace = (files: Fileset, delegate: Delegate) =>
  FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: 'IMAGE',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
  });

async function withFallback<T>(create: (delegate: Delegate) => Promise<T>): Promise<T> {
  try {
    return await create('GPU');
  } catch (error) {
    console.warn('GPU delegate unavailable, using CPU', error);
    return create('CPU');
  }
}

export function createCameraSource(): CameraSource {
  const frame: PlayerFrame = createPlayerFrame();
  const facePipeline = new FacePipeline(frame.face);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;

  let pose: PoseLandmarker | undefined;
  let face: FaceLandmarker | undefined;
  let files: Fileset | undefined;
  let stream: MediaStream | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const raw = new Float32Array(JOINT_NAMES.length * 3);
  const confidence = new Float32Array(JOINT_NAMES.length);
  // MediaPipe's depth is much noisier than x/y.
  const filters = Array.from(raw, (_, i) => (i % 3 === 2 ? new OneEuro(0.5, 0.8) : new OneEuro(1.2, 3)));
  const screenX = new OneEuro(1, 2);
  const liftFilter = new OneEuro(2, 4);
  const lift = new LiftEstimator();
  const presence = new Presence();

  let norm: Lm[] | undefined;
  let good = false;
  let facePending = false;
  let liftTarget: number | null = null;
  let newFrame = false;
  let lastUpdate = 0;
  let lastPose = 0;
  let lastStamp = 0;
  let failures = 0;
  let recovering = false;
  const timings = { poseMs: 0, faceMs: 0 };

  // For live streams currentTime advances on every render, so it cannot tell camera frames apart.
  const onVideoFrame = (): void => {
    newFrame = true;
    if (!disposed) video.requestVideoFrameCallback(onVideoFrame);
  };
  video.requestVideoFrameCallback(onVideoFrame);

  async function openCamera(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('The camera needs a secure page: open this exhibit from http://localhost or https.');
    }
    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
    } catch (error) {
      throw cameraError(error);
    }
    if (disposed) {
      stopTracks(next);
      return;
    }
    stream = next;
    next.getVideoTracks()[0].addEventListener('ended', recover);
    video.srcObject = next;
    newFrame = false;
    await video.play();
  }

  function recover(): void {
    if (disposed || retry !== undefined) return;
    console.warn('Camera stopped; trying to reconnect');
    stopTracks(stream);
    retry = setTimeout(async () => {
      retry = undefined;
      try {
        await openCamera();
      } catch (error) {
        console.warn(error);
        recover();
      }
    }, 2000);
  }

  function reset(): void {
    for (const f of filters) f.reset();
    screenX.reset();
    liftFilter.reset();
    lift.reset();
    liftTarget = null;
    frame.lift = 0;
    frame.screenX = 0;
    for (const name of JOINT_NAMES) {
      frame.joints[name].pos.set(0, 0, 0);
      frame.joints[name].confidence = 0;
    }
    facePipeline.reset();
  }

  /** A GPU that accepted the model can still fail on first use (driver loss, sleep/wake). */
  async function rebuildOnCpu(): Promise<void> {
    if (recovering || !files) return;
    recovering = true;
    try {
      const nextPose = await createPose(files, 'CPU');
      const nextFace = await createFace(files, 'CPU');
      pose?.close();
      face?.close();
      if (disposed) {
        nextPose.close();
        nextFace.close();
      } else {
        pose = nextPose;
        face = nextFace;
        failures = 0;
      }
    } catch (error) {
      console.error(error);
    } finally {
      recovering = false;
    }
  }

  function readPose(nowMs: number): void {
    lastStamp = Math.max(nowMs, lastStamp + 1);
    const start = performance.now();
    const result = pose!.detectForVideo(video, lastStamp);
    timings.poseMs = average(timings.poseMs, performance.now() - start);

    norm = result.landmarks[0];
    const world = result.worldLandmarks[0];
    good = !!norm && !!world && torsoVisible(norm);
    // Dropouts hold the last joints.
    if (!good) return;

    const dt = clamp((nowMs - lastPose) / 1000, 0.001, 0.2);
    lastPose = nowMs;
    jointsFromPose(world, norm!, raw, confidence);
    for (let j = 0; j < JOINT_NAMES.length; j++) {
      const joint = frame.joints[JOINT_NAMES[j]];
      const i = j * 3;
      joint.pos.set(
        filters[i].filter(raw[i], dt),
        filters[i + 1].filter(raw[i + 1], dt),
        filters[i + 2].filter(raw[i + 2], dt),
      );
      joint.confidence = confidence[j];
    }

    const n = norm!;
    frame.screenX = screenX.filter(clamp(1 - (n[L_HIP].x + n[R_HIP].x), -1, 1), dt);
    liftTarget = measureLift(n, world, dt);
  }

  function measureLift(n: Lm[], world: Lm[], dt: number): number | null {
    for (const i of [L_HIP, R_HIP, L_ANKLE, R_ANKLE]) {
      if ((n[i].visibility ?? 0) < 0.5 || !inFrame(n[i])) {
        lift.reset();
        liftFilter.reset();
        return null;
      }
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const hipX = (n[L_HIP].x + n[R_HIP].x) / 2;
    const hipY = (n[L_HIP].y + n[R_HIP].y) / 2;
    const torsoPx = Math.hypot(
      ((n[L_SHOULDER].x + n[R_SHOULDER].x) / 2 - hipX) * vw,
      ((n[L_SHOULDER].y + n[R_SHOULDER].y) / 2 - hipY) * vh,
    );
    const torsoM = Math.hypot(
      (world[L_SHOULDER].x + world[R_SHOULDER].x - world[L_HIP].x - world[R_HIP].x) / 2,
      (world[L_SHOULDER].y + world[R_SHOULDER].y - world[L_HIP].y - world[R_HIP].y) / 2,
    );
    return liftFilter.filter(lift.update(hipY * vh, torsoPx, torsoM, dt), dt);
  }

  return {
    video,

    async start() {
      try {
        files = await FilesetResolver.forVisionTasks(WASM);
        pose = await withFallback((d) => createPose(files!, d));
        face = await withFallback((d) => createFace(files!, d));
      } catch (error) {
        console.error(error);
        throw new Error('The body-tracking models could not be loaded. Run "npm run setup" and reload.');
      }
      if (disposed) return;
      // Absorbs the first-inference hitch behind the loading screen.
      const blank = document.createElement('canvas');
      blank.width = blank.height = 256;
      blank.getContext('2d')!.fillRect(0, 0, 256, 256);
      pose.detectForVideo(blank, 1);
      face.detect(blank);
      await openCamera();
    },

    update(nowMs) {
      const dt = lastUpdate ? clamp((nowMs - lastUpdate) / 1000, 0, 0.1) : 0;
      lastUpdate = nowMs;

      // Pose and face take turns, so the two never share one 16 ms render budget.
      const faceTurn = facePending;
      facePending = false;
      if (!faceTurn && newFrame && pose && !recovering && video.readyState >= 2 && video.videoWidth > 0) {
        newFrame = false;
        try {
          readPose(nowMs);
          failures = 0;
          facePending = good;
        } catch (error) {
          good = false;
          console.warn(error);
          if (++failures === 5) void rebuildOnCpu();
        }
      }
      if (lastStamp && nowMs - lastStamp > STALE_MS) good = false;

      const was = frame.present;
      frame.present = presence.update(good, dt);
      if (was && !frame.present) reset();

      if (frame.present) {
        if (faceTurn && good && face && norm) {
          const start = performance.now();
          try {
            facePipeline.process(video, norm, face, nowMs);
          } catch (error) {
            console.warn(error);
          }
          timings.faceMs = average(timings.faceMs, performance.now() - start);
        }
        facePipeline.rotate(nowMs, dt);
        if (liftTarget === null) frame.lift += (0 - frame.lift) * damp(dt, 0.15);
        else frame.lift = liftTarget;
      }
      return frame;
    },

    debug: () => ({ poseMs: timings.poseMs, faceMs: timings.faceMs, faceFound: facePipeline.found }),

    dispose() {
      disposed = true;
      clearTimeout(retry);
      stopTracks(stream);
      video.srcObject = null;
      pose?.close();
      face?.close();
      pose = face = undefined;
      reset();
    },
  };
}

function average(previous: number, sample: number): number {
  return previous ? previous + (sample - previous) * 0.1 : sample;
}

function stopTracks(stream: MediaStream | undefined): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

function cameraError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new Error('The camera is blocked. Allow camera access for this page, then reload.');
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new Error('No camera was found. Plug in or enable a webcam, then reload.');
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return new Error('The camera is busy. Close other apps that use it (video calls, Photo Booth), then reload.');
  }
  return new Error(`The camera could not start: ${error instanceof Error ? error.message : String(error)}`);
}
