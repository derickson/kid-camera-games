/**
 * Pure rules and inverse kinematics. Screen units: 1 = the shorter side of the screen; x = 0 is
 * the centre and y grows downward. Depth z is 1 at the T. rex's head; smaller is nearer the
 * camera. The dinosaur walks toward us, so the world slides away: z only increases.
 */
import type { FaceInput } from '../monster/logic';

export const GOAL = 12;
export const PARTY_S = 6;
export const ABSENT_RESET_S = 3;
export const CALIBRATE_S = 0.8;
export const HORIZON = 0.34;
export const FLOOR = 0.96;
export const WALK_Z = 0.14;
const SPAWN_Z = 0.5;
const GAP_S = 1.7;
export const HIT_RADIUS = 0.15;

export function project(x: number, y: number, z: number): { x: number; y: number; scale: number } {
  return { x: x / z, y: HORIZON + (y - HORIZON) / z, scale: 1 / z };
}

export interface Treat {
  kind: 'balloon' | 'fruit';
  /** Position on the head's plane. */
  x: number;
  y: number;
  z: number;
  color: number;
  /** Seconds since it was eaten or set free; -1 while waiting on its stump. */
  taken: number;
}

export interface State {
  phase: 'waiting' | 'play' | 'party';
  time: number;
  absent: number;
  score: number;
  round: number;
  baseY: number;
  samples: number;
  headX: number;
  headY: number;
  /** The body trails the head, so it leans and steps after it. */
  bodyX: number;
  /** The baby runs to the side the next treat is on. */
  babyX: number;
  /** Seconds left of the baby's happy jumping. */
  cheer: number;
  jaw: number;
  travel: number;
  treats: Treat[];
  spawnWait: number;
  spawned: number;
}

export const EV = { ARRIVE: 1, LEAVE: 2, EAT: 4, FREE: 8, PARTY: 16, AGAIN: 32 } as const;

export function createState(): State {
  return {
    phase: 'waiting', time: 0, absent: 0, score: 0, round: 0, baseY: 0.45, samples: 0,
    headX: 0, headY: 0.52, bodyX: 0, babyX: 0.3, cheer: 0, jaw: 0, travel: 0, treats: [],
    spawnWait: 0.5, spawned: 0,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const reachX = (halfW: number) => Math.max(0.1, halfW - 0.2);

/** The treat that will reach the head soonest. */
export function nextTreat(s: State): Treat | undefined {
  let best: Treat | undefined;
  for (const t of s.treats) if (t.taken < 0 && t.z < 1.09 && (!best || t.z > best.z)) best = t;
  return best;
}

export function headTarget(faceX: number, faceY: number, baseY: number, halfW: number): [number, number] {
  return [
    clamp((faceX - 0.5) * 2.4 * halfW, -reachX(halfW), reachX(halfW)),
    clamp(0.54 + (faceY - baseY) * 2.6, 0.34, 0.76),
  ];
}

export function step(s: State, face: FaceInput, dt: number, halfW: number, random = Math.random): number {
  let events = 0;
  s.time += dt;
  if (face.present) {
    s.absent = 0;
    if (s.phase === 'waiting') {
      s.phase = 'play';
      s.time = 0;
      s.score = 0;
      s.samples = 0;
      events |= EV.ARRIVE;
    }
    if (s.time < CALIBRATE_S && s.phase === 'play' && s.score === 0) {
      s.samples++;
      s.baseY += (clamp(face.y, 0.25, 0.7) - s.baseY) / s.samples;
    }
    const [tx, ty] = headTarget(face.x, face.y, s.baseY, halfW);
    const k = 1 - Math.exp(-dt * 12);
    s.headX += (tx - s.headX) * k;
    s.headY += (ty - s.headY) * k;
    s.jaw += (clamp((face.jaw - 0.06) / 0.4, 0, 1) - s.jaw) * (1 - Math.exp(-dt * 20));
  } else {
    s.absent += dt;
    s.jaw *= Math.exp(-dt * 4);
    if (s.phase !== 'waiting' && s.absent > ABSENT_RESET_S) {
      s.phase = 'waiting';
      s.time = 0;
      s.score = 0;
      events |= EV.LEAVE;
    }
  }
  s.bodyX += (s.headX * 0.65 - s.bodyX) * (1 - Math.exp(-dt * 3));

  const next = nextTreat(s);
  const side = next ? (next.x >= s.bodyX ? 1 : -1) : s.babyX >= s.bodyX ? 1 : -1;
  const edge = Math.max(0.1, halfW - 0.1);
  s.babyX += (clamp(s.bodyX + side * 0.34, -edge, edge) - s.babyX) * (1 - Math.exp(-dt * 4));
  s.cheer = Math.max(0, s.cheer - dt);

  if (s.phase === 'party' && s.time > PARTY_S) {
    s.phase = 'play';
    s.time = CALIBRATE_S;
    s.score = 0;
    s.round++;
    events |= EV.AGAIN;
  }

  const dz = WALK_Z * dt;
  s.travel += dz;
  s.spawnWait -= dt;
  if (s.spawnWait <= 0 && s.phase !== 'party') {
    s.spawnWait = GAP_S;
    const kind = s.spawned++ % 2 ? 'fruit' : 'balloon';
    s.treats.push({
      kind,
      x: (random() * 2 - 1) * reachX(halfW),
      // Balloons float high on strings; fruit sits lower, on taller or shorter stumps.
      y: kind === 'balloon' ? 0.38 + random() * 0.2 : 0.6 + random() * 0.15,
      z: SPAWN_Z,
      color: Math.floor(random() * 5),
      taken: -1,
    });
  }

  for (const treat of s.treats) {
    treat.z += dz;
    if (treat.taken >= 0) {
      treat.taken += dt;
      continue;
    }
    if (s.phase !== 'play' || !face.present || Math.abs(treat.z - 1) > 0.09) continue;
    if (Math.hypot(treat.x - s.headX, treat.y - s.headY) > HIT_RADIUS) continue;
    treat.taken = 0;
    s.score++;
    s.cheer = 0.9;
    events |= treat.kind === 'fruit' ? EV.EAT : EV.FREE;
    if (s.score >= GOAL) {
      s.phase = 'party';
      s.time = 0;
      events |= EV.PARTY;
    }
  }
  s.treats = s.treats.filter((t) => t.z < 4 && !(t.taken > (t.kind === 'fruit' ? 0.25 : 4)));
  return events;
}

export interface Point {
  x: number;
  y: number;
}

/** The middle joint of a two-bone limb. `bend` (+1/-1) picks which way it buckles. */
export function twoBone(root: Point, target: Point, a: number, b: number, bend: number): Point {
  const dx = target.x - root.x, dy = target.y - root.y;
  const d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  const angle = Math.atan2(dy, dx) + bend * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  return { x: root.x + Math.cos(angle) * a, y: root.y + Math.sin(angle) * a };
}

/**
 * FABRIK: pulls a chain of equal links so its first point sits at `root` and its last as close
 * to `tip` as the links allow. Mutates and returns `chain`, which remembers its last shape.
 */
export function solveChain(chain: Point[], root: Point, tip: Point, link: number): Point[] {
  const place = (p: Point, anchor: Point) => {
    const d = Math.hypot(p.x - anchor.x, p.y - anchor.y) || 1;
    p.x = anchor.x + ((p.x - anchor.x) / d) * link;
    p.y = anchor.y + ((p.y - anchor.y) / d) * link;
  };
  const last = chain.length - 1;
  for (let pass = 0; pass < 4; pass++) {
    chain[last].x = tip.x;
    chain[last].y = tip.y;
    for (let i = last - 1; i >= 0; i--) place(chain[i], chain[i + 1]);
    chain[0].x = root.x;
    chain[0].y = root.y;
    for (let i = 1; i <= last; i++) place(chain[i], chain[i - 1]);
  }
  return chain;
}
