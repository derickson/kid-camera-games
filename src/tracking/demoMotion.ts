/** Synthetic child motion for the demo source. Pure; already in mirrored stage axes. */
import { JOINT_NAMES, type JointName } from '../types';

type Dir = readonly [out: number, up: number, forward: number];
interface Pose {
  armL: Dir; foreL: Dir; armR: Dir; foreR: Dir;
  thighL: Dir; shinL: Dir; thighR: Dir; shinR: Dir;
  lift: number; sway: number;
}

const DOWN: Dir = [0.05, -1, 0];
const ARM_REST: Dir = [0.3, -1, 0.05];
const UP: Dir = [0.25, 1, 0.05];
const OUT: Dir = [1, 0, 0];
const REST: Pose = {
  armL: ARM_REST, foreL: ARM_REST, armR: ARM_REST, foreR: ARM_REST,
  thighL: DOWN, shinL: DOWN, thighR: DOWN, shinR: DOWN,
  lift: 0, sway: 0,
};

const MOVES: ((t: number) => Partial<Pose>)[] = [
  // wave with the screen-right arm
  (t) => ({ armL: [1, 0.25, 0.1], foreL: [Math.sin(t * 9) * 0.6, 1, 0.15] }),
  // both arms up
  (t) => ({ armL: UP, foreL: [0.1 + 0.15 * Math.sin(t * 4), 1, 0], armR: UP, foreR: [0.1 + 0.15 * Math.sin(t * 4), 1, 0] }),
  // T-pose
  () => ({ armL: OUT, foreL: OUT, armR: OUT, foreR: OUT }),
  // hands on hips
  () => ({ armL: [0.8, -0.65, -0.1], foreL: [-0.8, -0.5, 0.15], armR: [0.8, -0.65, -0.1], foreR: [-0.8, -0.5, 0.15] }),
  // march in place
  (t) => {
    const s = Math.sin(t * 5);
    const l = Math.max(s, 0);
    const r = Math.max(-s, 0);
    return {
      thighL: [0.05, l - 1 + 0.2 * l, l], shinL: [0.05, -1, -0.3 * l],
      thighR: [0.05, r - 1 + 0.2 * r, r], shinR: [0.05, -1, -0.3 * r],
      armL: [0.25, -1, s * 0.6], foreL: [0.2, -0.8, s * 0.6 + 0.4],
      armR: [0.25, -1, -s * 0.6], foreR: [0.2, -0.8, -s * 0.6 + 0.4],
    };
  },
  // squat
  (t) => {
    const k = 0.75 + 0.25 * Math.sin(t * 2.5);
    const thigh: Dir = [0.35 * k, -1 + 0.55 * k, 0.9 * k];
    const shin: Dir = [-0.05, -1, -0.55 * k];
    return {
      thighL: thigh, shinL: shin, thighR: thigh, shinR: shin, lift: -0.22 * k,
      armL: [0.3, -0.1, 1], foreL: [0.1, 0, 1], armR: [0.3, -0.1, 1], foreR: [0.1, 0, 1],
    };
  },
  // small jumps
  (t) => {
    const h = Math.sin(t * 4.5);
    const bend = Math.max(-h, 0);
    const thigh: Dir = [0.1, -1, 0.5 * bend];
    const shin: Dir = [0.05, -1, -0.4 * bend];
    const arm: Dir = [0.8, -0.4 + 0.9 * Math.max(h, 0), 0.1];
    return {
      thighL: thigh, shinL: shin, thighR: thigh, shinR: shin,
      lift: h > 0 ? 0.22 * h : -0.08 * bend,
      armL: arm, foreL: arm, armR: arm, foreR: arm,
    };
  },
  // sway side to side
  (t) => {
    const s = Math.sin(t * 2.2);
    return {
      sway: s,
      armL: [0.7, -0.5 + 0.3 * s, 0.1], foreL: [0.6, 0.2 + 0.5 * s, 0.2],
      armR: [0.7, -0.5 - 0.3 * s, 0.1], foreR: [0.6, 0.2 - 0.5 * s, 0.2],
    };
  },
];

export const MOVE_SECONDS = 3.5;
const BLEND_SECONDS = 0.7;
export const LOOP_SECONDS = MOVE_SECONDS * MOVES.length;

const smooth = (x: number) => x * x * (3 - 2 * x);

export interface DemoState {
  pos: Record<JointName, [number, number, number]>;
  lift: number;
  screenX: number;
}

export function createDemoState(): DemoState {
  const pos = {} as DemoState['pos'];
  for (const name of JOINT_NAMES) pos[name] = [0, 0, 0];
  return { pos, lift: 0, screenX: 0 };
}

/** Writes the joints at time `seconds` into `state`. */
export function demoMotion(seconds: number, state: DemoState): DemoState {
  const t = seconds % LOOP_SECONDS;
  const index = Math.floor(t / MOVE_SECONDS);
  const local = t - index * MOVE_SECONDS;
  const previous = (index + MOVES.length - 1) % MOVES.length;
  const w = smooth(Math.min(local / BLEND_SECONDS, 1));
  const a: Pose = { ...REST, ...MOVES[previous](local + MOVE_SECONDS) };
  const b: Pose = { ...REST, ...MOVES[index](local) };

  const lean = (a.sway + (b.sway - a.sway) * w) * 0.07;
  const p = state.pos;
  for (const side of ['L', 'R'] as const) {
    const sx = side === 'L' ? 1 : -1;
    set(p[`hip${side}`], sx * 0.09, 0, 0);
    set(p[`shoulder${side}`], sx * 0.15 + lean, 0.4, 0);
    limb(p[`shoulder${side}`], p[`elbow${side}`], a[`arm${side}`], b[`arm${side}`], w, sx, 0.23);
    limb(p[`elbow${side}`], p[`wrist${side}`], a[`fore${side}`], b[`fore${side}`], w, sx, 0.2);
    limb(p[`wrist${side}`], p[`hand${side}`], a[`fore${side}`], b[`fore${side}`], w, sx, 0.08);
    limb(p[`hip${side}`], p[`knee${side}`], a[`thigh${side}`], b[`thigh${side}`], w, sx, 0.31);
    limb(p[`knee${side}`], p[`ankle${side}`], a[`shin${side}`], b[`shin${side}`], w, sx, 0.29);
    const ankle = p[`ankle${side}`];
    set(p[`toe${side}`], ankle[0] + sx * 0.01, ankle[1] - 0.04, ankle[2] + 0.12);
  }
  set(p.head, lean * 1.4, 0.6, 0);
  state.lift = a.lift + (b.lift - a.lift) * w;
  state.screenX = lean * 4;
  return state;
}

function set(v: [number, number, number], x: number, y: number, z: number): void {
  v[0] = x;
  v[1] = y;
  v[2] = z;
}

function limb(
  from: [number, number, number], to: [number, number, number],
  a: Dir, b: Dir, w: number, sx: number, length: number,
): void {
  const x = (a[0] + (b[0] - a[0]) * w) * sx;
  const y = a[1] + (b[1] - a[1]) * w;
  const z = a[2] + (b[2] - a[2]) * w;
  const s = length / (Math.hypot(x, y, z) || 1);
  set(to, from[0] + x * s, from[1] + y * s, from[2] + z * s);
}
