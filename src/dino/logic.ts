/**
 * Pure rules. World units: 1 = the shorter side of the screen; x = 0 is the screen centre and
 * y grows downward from the top of the centred unit square.
 */
import type { PlayerFrame, Side } from '../types';

export const GOAL = 15;
export const PARTY_S = 6;
export const ABSENT_RESET_S = 3;
export const GROUND_Y = 0.9;
export const NECK_Y = 0.63;
export const NECK = 0.47;
export const WALK_SPEED = 0.12;
export const BITE_RADIUS = 0.085;
const TREE_GAP = 0.62;

export interface Arm {
  /** Outward from the body (+ is forward for the dinosaur) and up, in arm lengths. */
  handX: number;
  handY: number;
  elbowX: number;
  elbowY: number;
}

export const RESTING: Arm = { handX: 0.15, handY: -0.95, elbowX: 0.08, elbowY: -0.5 };

/**
 * Reads whichever arm is raised higher. `current` is kept unless the other hand is clearly
 * higher, so the neck does not flicker between arms. Returns null if neither arm is visible.
 */
export function readArm(joints: PlayerFrame['joints'], current: Side): { side: Side; arm: Arm } | null {
  const seen = (s: Side) => joints[`wrist${s}`].confidence >= 0.4 && joints[`shoulder${s}`].confidence >= 0.4;
  const height = (s: Side) => joints[`wrist${s}`].pos.y - joints[`shoulder${s}`].pos.y;
  const other: Side = current === 'L' ? 'R' : 'L';
  let side = current;
  if (!seen(current) || (seen(other) && height(other) > height(current) + 0.08)) side = other;
  if (!seen(side)) return null;

  const shoulder = joints[`shoulder${side}`].pos;
  const elbow = joints[`elbow${side}`].pos;
  const wrist = joints[`wrist${side}`].pos;
  const length = Math.max(0.25, shoulder.distanceTo(elbow) + elbow.distanceTo(wrist));
  // Suit "L" is on screen right, so its outward direction is +x.
  const out = side === 'L' ? 1 : -1;
  return {
    side,
    arm: {
      handX: ((wrist.x - shoulder.x) * out) / length,
      handY: (wrist.y - shoulder.y) / length,
      elbowX: ((elbow.x - shoulder.x) * out) / length,
      elbowY: (elbow.y - shoulder.y) / length,
    },
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Screen position of a point of the arm, measured from the base of the neck. */
export function neckPoint(x: number, y: number, baseX: number, forward: number): [number, number] {
  return [
    baseX + NECK * (forward + 0.8 * clamp(x, -0.2, 1.05)),
    // Lowering the arm only dips the head a little, so it never ploughs the ground.
    Math.min(GROUND_Y - 0.08, NECK_Y - NECK * (y > 0 ? Math.min(y, 1.05) : y * 0.3)),
  ];
}

export function dinoX(halfW: number): number {
  return -halfW + 0.27;
}

export interface Fruit {
  /** Offset from the tree trunk. */
  dx: number;
  y: number;
  kind: number;
  eaten: boolean;
}

export interface Tree {
  x: number;
  fruit: Fruit[];
  seed: number;
}

export interface State {
  phase: 'waiting' | 'play' | 'party';
  time: number;
  absent: number;
  score: number;
  round: number;
  side: Side;
  arm: Arm;
  headX: number;
  headY: number;
  elbowX: number;
  elbowY: number;
  /** Distance walked, for parallax and legs. */
  travel: number;
  trees: Tree[];
}

export const EV = { ARRIVE: 1, LEAVE: 2, BITE: 4, PARTY: 8, AGAIN: 16 } as const;

export function createState(): State {
  return {
    phase: 'waiting', time: 0, absent: 0, score: 0, round: 0, side: 'L', arm: { ...RESTING },
    headX: 0, headY: NECK_Y, elbowX: 0, elbowY: NECK_Y, travel: 0, trees: [],
  };
}

export function plantTree(x: number, random: () => number): Tree {
  const count = 2 + Math.floor(random() * 2);
  const first = random();
  return {
    x,
    seed: Math.floor(random() * 1000),
    // All within the arc of a raised arm, at varied heights.
    fruit: Array.from({ length: count }, (_, i) => ({
      dx: (i - (count - 1) / 2) * 0.13,
      y: NECK_Y - NECK * (0.35 + 0.6 * ((first + i * 0.41) % 1)),
      kind: Math.floor(random() * 4),
      eaten: false,
    })),
  };
}

export function step(
  s: State, present: boolean, joints: PlayerFrame['joints'], dt: number, halfW: number, random = Math.random,
): number {
  let events = 0;
  s.time += dt;
  if (present) {
    s.absent = 0;
    if (s.phase === 'waiting') {
      s.phase = 'play';
      s.time = 0;
      s.score = 0;
      events |= EV.ARRIVE;
    }
  } else {
    s.absent += dt;
    if (s.phase !== 'waiting' && s.absent > ABSENT_RESET_S) {
      s.phase = 'waiting';
      s.time = 0;
      s.score = 0;
      events |= EV.LEAVE;
    }
  }
  if (s.phase === 'party' && s.time > PARTY_S) {
    s.phase = 'play';
    s.time = 0;
    s.score = 0;
    s.round++;
    events |= EV.AGAIN;
  }

  const read = present ? readArm(joints, s.side) : null;
  if (read) s.side = read.side;
  const target = read?.arm ?? RESTING;
  const k = 1 - Math.exp(-dt * 12);
  for (const key of ['handX', 'handY', 'elbowX', 'elbowY'] as const) s.arm[key] += (target[key] - s.arm[key]) * k;
  const base = dinoX(halfW) + 0.13;
  [s.headX, s.headY] = neckPoint(s.arm.handX, s.arm.handY, base, 0.22);
  [s.elbowX, s.elbowY] = neckPoint(s.arm.elbowX, s.arm.elbowY, base, 0.05);

  // The dinosaur strolls only while someone is playing.
  const walk = s.phase === 'waiting' || !present ? 0 : WALK_SPEED * dt;
  s.travel += walk;
  for (const tree of s.trees) tree.x -= walk;
  s.trees = s.trees.filter((tree) => tree.x > -halfW - 0.4);
  let end = s.trees.length ? s.trees[s.trees.length - 1].x : dinoX(halfW) + 0.05;
  while (end < halfW + 0.4) s.trees.push(plantTree((end += TREE_GAP * (0.85 + random() * 0.3)), random));

  if (s.phase === 'play' && present) {
    for (const tree of s.trees) {
      for (const f of tree.fruit) {
        if (f.eaten || s.phase !== 'play') continue;
        if (Math.hypot(tree.x + f.dx - s.headX, f.y - s.headY) > BITE_RADIUS) continue;
        f.eaten = true;
        s.score++;
        events |= EV.BITE;
        if (s.score >= GOAL) {
          s.phase = 'party';
          s.time = 0;
          events |= EV.PARTY;
        }
      }
    }
  }
  return events;
}
