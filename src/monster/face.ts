/** Camera face tracking only: position, expression and tilt of the biggest face in view. */
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { OneEuro } from '../tracking/oneEuro';
import type { FaceInput } from './logic';

export interface FaceSource {
  start(): Promise<void>;
  update(nowMs: number): FaceInput;
}

const blank = (): FaceInput => ({
  present: false, x: 0.5, y: 0.45, jaw: 0, roll: 0, blink: 0, smile: 0, brow: 0, pucker: 0,
});

export function createCameraFace(): FaceSource {
  const out = blank();
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const fx = new OneEuro(1.5, 4);
  const fy = new OneEuro(1.5, 4);
  const froll = new OneEuro(1, 1.5);
  let landmarker: FaceLandmarker | undefined;
  let lastFrame = -1;
  let lastSeen = -Infinity;
  let lastRead = 0;

  return {
    async start() {
      const files = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      const create = (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: '/mediapipe/models/face_landmarker.task', delegate },
          runningMode: 'VIDEO',
          numFaces: 3,
          outputFaceBlendshapes: true,
        });
      landmarker = await create('GPU').catch(() => create('CPU'));
      video.srcObject = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      });
      await video.play();
    },

    update(nowMs) {
      if (landmarker && video.readyState >= 2 && video.currentTime !== lastFrame) {
        lastFrame = video.currentTime;
        const result = landmarker.detectForVideo(video, nowMs);
        // The nearest (largest) face plays; onlookers are smaller.
        let best = -1, size = 0;
        result.faceLandmarks.forEach((p, i) => {
          const h = Math.hypot(p[152].x - p[10].x, p[152].y - p[10].y);
          if (h > size) {
            size = h;
            best = i;
          }
        });
        if (best >= 0) {
          const p = result.faceLandmarks[best];
          const dt = Math.min(0.2, Math.max(0.001, (nowMs - lastRead) / 1000));
          lastRead = lastSeen = nowMs;
          // Mirror x, like a looking glass.
          out.x = fx.filter(1 - p[1].x, dt);
          out.y = fy.filter(p[1].y, dt);
          const aspect = video.videoWidth / video.videoHeight;
          // Outer eye corners 33 / 263; mirroring flips the sign of the roll.
          out.roll = froll.filter(-Math.atan2(p[263].y - p[33].y, (p[263].x - p[33].x) * aspect), dt);
          let jaw = 0, blink = 0, smile = 0, brow = 0, pucker = 0;
          for (const c of result.faceBlendshapes[best]?.categories ?? []) {
            const n = c.categoryName;
            if (n === 'jawOpen') jaw = c.score;
            else if (n === 'browInnerUp') brow = c.score;
            else if (n === 'mouthPucker' || n === 'mouthFunnel') pucker = Math.max(pucker, c.score);
            else if (n.startsWith('eyeBlink')) blink += c.score / 2;
            else if (n.startsWith('mouthSmile')) smile += c.score / 2;
          }
          Object.assign(out, { jaw, blink, smile, brow, pucker });
        }
      }
      out.present = nowMs - lastSeen < 500;
      return out;
    },
  };
}

/** No camera: a pretend child who chases candy. `aim` returns where to put their head. */
export function createDemoFace(aim: () => { x: number; y: number }): FaceSource {
  const out = blank();
  return {
    async start() {},
    update(nowMs) {
      const t = nowMs / 1000;
      const target = aim();
      out.present = true;
      out.x += (target.x - out.x) * 0.06;
      out.y += (target.y - out.y) * 0.06;
      out.jaw = Math.sin(t * 4) > -0.2 ? 0.6 : 0;
      out.roll = Math.sin(t) * 0.08;
      out.blink = t % 3 > 2.85 ? 1 : 0;
      out.brow = t % 6 > 4 ? 0.8 : 0;
      out.smile = t % 9 > 6 ? 0.7 : 0;
      return out;
    },
  };
}
