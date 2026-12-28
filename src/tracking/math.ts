/** Pure tracking math: no DOM, no MediaPipe runtime. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { JOINT_NAMES, type JointName } from '../types';

export interface Lm {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Frame-rate independent blend factor for time constant `tau` seconds. */
export function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / tau);
}

// MediaPipe pose indices. "Left"/"right" there is the person's own anatomy.
export const NOSE = 0;
export const L_EYE = 2;
export const R_EYE = 5;
export const L_EAR = 7;
export const R_EAR = 8;
export const L_MOUTH = 9;
export const R_MOUTH = 10;
export const L_SHOULDER = 11;
export const R_SHOULDER = 12;
export const L_HIP = 23;
export const R_HIP = 24;
export const L_ANKLE = 27;
export const R_ANKLE = 28;

// Suit L is driven by the child's RIGHT landmarks (mirror).
const SOURCES: Record<JointName, readonly number[]> = {
  shoulderL: [12], shoulderR: [11],
  elbowL: [14], elbowR: [13],
  wristL: [16], wristR: [15],
  handL: [18, 20], handR: [17, 19],
  hipL: [24], hipR: [23],
  kneeL: [26], kneeR: [25],
  ankleL: [28], ankleR: [27],
  toeL: [32], toeR: [31],
  head: [L_EAR, R_EAR],
};

export function inFrame(p: Lm): boolean {
  return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

function seen(p: Lm): number {
  return (p.visibility ?? 0) * (inFrame(p) ? 1 : 0.3);
}

/**
 * MediaPipe world (x image right, y down, z away; unmirrored) to mirrored stage axes,
 * relative to the hip midpoint: stage = (-x, -y, -z).
 * `pos` holds 3 floats and `conf` 1 float per entry of JOINT_NAMES.
 */
export function jointsFromPose(world: readonly Lm[], norm: readonly Lm[], pos: Float32Array, conf: Float32Array): void {
  const a = world[L_HIP];
  const b = world[R_HIP];
  const ox = (a.x + b.x) / 2;
  const oy = (a.y + b.y) / 2;
  const oz = (a.z + b.z) / 2;
  for (let j = 0; j < JOINT_NAMES.length; j++) {
    const src = SOURCES[JOINT_NAMES[j]];
    let x = 0, y = 0, z = 0, c = 0;
    for (let k = 0; k < src.length; k++) {
      const i = src[k];
      x += world[i].x;
      y += world[i].y;
      z += world[i].z;
      c += seen(norm[i]);
    }
    const n = src.length;
    pos[j * 3] = ox - x / n;
    pos[j * 3 + 1] = oy - y / n;
    pos[j * 3 + 2] = oz - z / n;
    conf[j] = c / n;
  }
}

/** Shoulders are enough: a child close to the camera has their hips out of frame. */
export function torsoVisible(norm: readonly Lm[]): boolean {
  const l = norm[L_SHOULDER];
  const r = norm[R_SHOULDER];
  return (seen(l) + seen(r)) / 2 > 0.6;
}

export interface HeadBox {
  /** Centre and estimated head width, in video pixels. */
  cx: number;
  cy: number;
  width: number;
  /** Eye-line angle in video pixel space (0 = level, y down). */
  angle: number;
}

export function headBox(norm: readonly Lm[], vw: number, vh: number, out: HeadBox): boolean {
  const nose = norm[NOSE];
  const le = norm[L_EYE], re = norm[R_EYE];
  const la = norm[L_EAR], ra = norm[R_EAR];
  const lm = norm[L_MOUTH], rm = norm[R_MOUTH];
  const visibility = Math.max(nose.visibility ?? 0, la.visibility ?? 0, ra.visibility ?? 0);
  if (visibility < 0.5 || nose.x < -0.02 || nose.x > 1.02 || nose.y < -0.02 || nose.y > 1.02) return false;

  const ls = norm[L_SHOULDER], rs = norm[R_SHOULDER];
  const lh = norm[L_HIP], rh = norm[R_HIP];
  const ear = Math.hypot((la.x - ra.x) * vw, (la.y - ra.y) * vh);
  const eye = Math.hypot((le.x - re.x) * vw, (le.y - re.y) * vh);
  const shoulder = Math.hypot((ls.x - rs.x) * vw, (ls.y - rs.y) * vh);
  const torso = Math.hypot((ls.x + rs.x - lh.x - rh.x) * vw, (ls.y + rs.y - lh.y - rh.y) * vh) / 2;
  // In profile the ear and eye spans collapse, so bound by body size (torso survives turning).
  const body = Math.max(shoulder, torso * 0.7);
  let width = Math.max(ear, eye * 2.2);
  if (body > 0) width = clamp(width, body * 0.36, body * 0.75);
  width = clamp(width, vh * 0.025, vh * 0.8);

  out.width = width;
  out.cx = ((nose.x + (le.x + re.x) / 2 + (la.x + ra.x) / 2 + (lm.x + rm.x) / 2) / 4) * vw;
  out.cy = ((nose.y + (le.y + re.y) / 2 + (la.y + ra.y) / 2 + (lm.y + rm.y) / 2) / 4) * vh;
  // In profile the two eyes nearly coincide and their angle is noise.
  out.angle = eye > width * 0.2 ? clamp(Math.atan2((le.y - re.y) * vh, (le.x - re.x) * vw), -0.8, 0.8) : 0;
  return true;
}

/**
 * Canvas setTransform() values mapping video pixels to the face canvas: the point (cx, cy)
 * lands in the centre, `angle` is levelled, `height` video pixels span `fill` of the canvas,
 * and the result is mirrored.
 */
export function faceTransform(
  cx: number, cy: number, angle: number, height: number, size: number, fill: number, out: number[],
): number[] {
  const s = (size * fill) / height;
  const cos = Math.cos(angle) * s;
  const sin = Math.sin(angle) * s;
  out[0] = -cos;
  out[1] = -sin;
  out[2] = -sin;
  out[3] = cos;
  out[4] = size / 2 + cos * cx + sin * cy;
  out[5] = size / 2 + sin * cx - cos * cy;
  return out;
}

const matrix = new Matrix4();
const scratch = new Vector3();
const scale = new Vector3();

/**
 * MediaPipe facial transformation matrix (column-major; x image right, y up, z toward the
 * camera) to a head rotation in mirrored stage axes. Reflecting across X (M R M) keeps
 * pitch and negates yaw and roll, i.e. quaternion (x, y, z, w) -> (x, -y, -z, w).
 */
export function faceRotationFromMatrix(data: ArrayLike<number>, out: Quaternion): Quaternion {
  matrix.fromArray(data as number[]).decompose(scratch, out, scale);
  return out.set(out.x, -out.y, -out.z, out.w);
}

/** `present` with asymmetric delays. */
export class Presence {
  present = false;
  private held = 0;

  constructor(private readonly onAfter = 0.3, private readonly offAfter = 1.2) {}

  update(good: boolean, dt: number): boolean {
    this.held = good === this.present ? 0 : this.held + dt;
    if (this.held >= (this.present ? this.offAfter : this.onAfter) - 1e-9) {
      this.present = good;
      this.held = 0;
    }
    return this.present;
  }
}

/** Hip height above a slowly adapting standing baseline, in metres. */
export class LiftEstimator {
  private baseline: number | null = null;

  /** hipY and torsoPx in image pixels (y down); torsoM is the same torso in metres. */
  update(hipY: number, torsoPx: number, torsoM: number, dt: number): number {
    if (torsoPx < 1) return 0;
    this.baseline ??= hipY;
    const mpp = torsoM / torsoPx;
    const lift = (this.baseline - hipY) * mpp;
    // Adapt slowly while off the baseline so a held crouch persists, faster near standing.
    this.baseline += (hipY - this.baseline) * damp(dt, Math.abs(lift) < 0.06 ? 1.5 : 5);
    return clamp(lift, -0.6, 0.6);
  }

  reset(): void {
    this.baseline = null;
  }
}

/**
 * Gain for a dark (or blown-out) room. Fed with the whole frame's mean luma, not the face's,
 * so that it corrects lighting and never "corrects" a child's skin tone.
 */
export function brightnessGain(meanLuma: number): number {
  const target = meanLuma < 100 ? 100 : meanLuma > 175 ? 175 : meanLuma;
  return clamp(target / Math.max(meanLuma, 1), 0.8, 1.8);
}
