import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { Quaternion } from 'three';
import type { FaceFrame } from '../types';
import { FACE_SIZE } from './frame';
import {
  brightnessGain, clamp, damp, faceRotationFromMatrix, faceTransform, headBox,
  type HeadBox, type Lm,
} from './math';
import { OneEuro } from './oneEuro';

const CROP_SIZE = 320;
/** Crop side in head widths: leaves the face about half the crop, ideal for the detector. */
const CROP_PADDING = 2.1;
/** Fraction of the face canvas height covered by forehead-to-chin. */
const FILL = 0.8;
const FALLBACK_AFTER_MS = 250;
const IDENTITY = new Quaternion();

/** Turns pose head landmarks plus a video frame into the masked, mirrored face canvas. */
export class FacePipeline {
  found = false;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly crop = canvas2d(CROP_SIZE, CROP_SIZE);
  private readonly luma = canvas2d(16, 9, { willReadFrequently: true });
  private readonly mask = makeMask();

  private readonly head: HeadBox = { cx: 0, cy: 0, width: 0, angle: 0 };
  private readonly boxX = new OneEuro(1.5, 4);
  private readonly boxY = new OneEuro(1.5, 4);
  private readonly boxW = new OneEuro(0.6, 2);
  private readonly cx = new OneEuro(1.5, 6);
  private readonly cy = new OneEuro(1.5, 6);
  private readonly height = new OneEuro(0.6, 2);
  private readonly angle = new OneEuro(1, 1.5);
  private readonly transform = [1, 0, 0, 1, 0, 0];
  private readonly target = new Quaternion();

  // Where the mesh sat relative to the pose head estimate, so the fallback frames alike.
  private offsetX = 0;
  private offsetY = 0;
  private heightRatio = 1.45;

  private lastHit = -Infinity;
  private lastRun = 0;
  private gain = 1;
  private filter = 'none';
  private frames = 0;

  constructor(private readonly face: FaceFrame) {
    this.ctx = face.canvas.getContext('2d')!;
  }

  /** Call once per new video frame while a player is present. */
  process(video: HTMLVideoElement, norm: readonly Lm[], landmarker: FaceLandmarker, nowMs: number): void {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const dt = clamp((nowMs - this.lastRun) / 1000, 0.001, 0.2);
    this.lastRun = nowMs;
    this.found = false;
    const head = this.head;
    if (!headBox(norm, vw, vh, head)) return;

    // All filtering is in units of frame height so the tuning is resolution independent.
    const bx = this.boxX.filter(head.cx / vh, dt) * vh;
    const by = this.boxY.filter(head.cy / vh, dt) * vh;
    const bw = this.boxW.filter(head.width / vh, dt) * vh;
    const side = bw * CROP_PADDING;
    const left = bx - side / 2;
    const top = by - side / 2;

    const crop = this.crop.getContext('2d')!;
    crop.fillStyle = '#000';
    crop.fillRect(0, 0, CROP_SIZE, CROP_SIZE);
    this.updateGain(video);
    crop.filter = this.filter;
    const k = CROP_SIZE / side;
    crop.drawImage(video, -left * k, -top * k, vw * k, vh * k);
    crop.filter = 'none';

    // IMAGE mode on purpose: VIDEO mode tracks in the previous image's coordinates, which a
    // moving, resizing crop invalidates. Detection on a head-sized crop is cheap and reliable.
    const result = landmarker.detect(this.crop);
    const points = result.faceLandmarks[0];
    let cx: number, cy: number, height: number, angle: number;

    if (points) {
      this.found = true;
      this.lastHit = nowMs;
      // 33 / 263: outer eye corners; 10 / 152: top of forehead / chin.
      angle = Math.atan2(points[263].y - points[33].y, points[263].x - points[33].x);
      const ux = -Math.sin(angle);
      const uy = Math.cos(angle);
      const chin = points[152];
      const brow = points[10];
      const span = (chin.x - brow.x) * ux + (chin.y - brow.y) * uy;
      // The mesh stops mid-forehead: extend upward a little.
      const centre = 0.5 - 0.05;
      cx = left + (brow.x + ux * span * centre) * side;
      cy = top + (brow.y + uy * span * centre) * side;
      height = span * 1.1 * side;

      const learn = damp(dt, 0.5);
      this.offsetX += ((cx - head.cx) / head.width - this.offsetX) * learn;
      this.offsetY += ((cy - head.cy) / head.width - this.offsetY) * learn;
      this.heightRatio += (height / head.width - this.heightRatio) * learn;

      const matrix = result.facialTransformationMatrixes[0];
      if (matrix) faceRotationFromMatrix(matrix.data, this.target);
    } else {
      // A blink of a miss holds the previous picture rather than jumping to the estimate.
      if (nowMs - this.lastHit < FALLBACK_AFTER_MS) return;
      cx = head.cx + this.offsetX * head.width;
      cy = head.cy + this.offsetY * head.width;
      height = head.width * this.heightRatio;
      angle = head.angle;
    }

    this.draw(
      video,
      this.cx.filter(cx / vh, dt) * vh,
      this.cy.filter(cy / vh, dt) * vh,
      this.angle.filter(angle, dt),
      this.height.filter(height / vh, dt) * vh,
    );
  }

  /** Call every render frame: eases the head rotation toward the latest measurement. */
  rotate(nowMs: number, dt: number): void {
    const lost = nowMs - this.lastHit > FALLBACK_AFTER_MS;
    this.face.rotation.slerp(lost ? IDENTITY : this.target, damp(dt, lost ? 0.3 : 0.08));
  }

  /** Forget everything about the current player. */
  reset(): void {
    this.ctx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
    this.crop.getContext('2d')!.clearRect(0, 0, CROP_SIZE, CROP_SIZE);
    this.face.version++;
    this.face.valid = false;
    this.face.rotation.identity();
    this.target.identity();
    for (const f of [this.boxX, this.boxY, this.boxW, this.cx, this.cy, this.height, this.angle]) f.reset();
    this.offsetX = this.offsetY = 0;
    this.heightRatio = 1.45;
    this.lastHit = -Infinity;
    this.found = false;
  }

  private draw(video: HTMLVideoElement, cx: number, cy: number, angle: number, height: number): void {
    const ctx = this.ctx;
    const t = faceTransform(cx, cy, angle, height, FACE_SIZE, FILL, this.transform);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
    ctx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]);
    ctx.filter = this.filter;
    ctx.drawImage(video, 0, 0);
    ctx.filter = 'none';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(this.mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.face.version++;
    this.face.valid = true;
  }

  private updateGain(video: HTMLVideoElement): void {
    // Sampled occasionally: getImageData allocates.
    if (this.frames++ % 15 !== 0) return;
    const ctx = this.luma.getContext('2d')!;
    ctx.drawImage(video, 0, 0, 16, 9);
    const { data } = ctx.getImageData(0, 0, 16, 9);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const wanted = brightnessGain(sum / (16 * 9));
    this.gain = this.filter === 'none' && this.frames === 1 ? wanted : this.gain + (wanted - this.gain) * 0.3;
    this.filter = Math.abs(this.gain - 1) < 0.03 ? 'none' : `brightness(${this.gain.toFixed(2)})`;
  }
}

function canvas2d(width: number, height: number, options?: CanvasRenderingContext2DSettings): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d', options);
  return canvas;
}

/** Feathered oval: opaque in the middle, fully transparent at and beyond the rim. */
function makeMask(): HTMLCanvasElement {
  const mask = canvas2d(FACE_SIZE, FACE_SIZE);
  const ctx = mask.getContext('2d')!;
  const half = FACE_SIZE / 2;
  ctx.translate(half, half);
  ctx.scale(FACE_SIZE * 0.39, FACE_SIZE * 0.48);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, '#000');
  gradient.addColorStop(0.84, '#000');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(-2, -2, 4, 4);
  return mask;
}
