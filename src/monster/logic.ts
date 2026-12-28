/**
 * Pure game rules. World units: 1 = the shorter of screen height and width; x = 0 is the
 * screen centre, y grows downward from the top of that square.
 */

export const GOAL = 10;
export const PARTY_S = 5;
export const ABSENT_RESET_S = 3;
export const CALIBRATE_S = 0.8;
export const BELT_Y = 0.79;
export const CANDY_Y = BELT_Y - 0.055;
export const BELT_SPEED = 0.15;
const SPAWN_EVERY_S = 1.5;
const BITE_RADIUS = 0.13;
export const SWALLOW_S = 0.28;
export const MOUTH_DROP = 0.07;

export interface FaceInput {
  present: boolean;
  /** Mirrored face centre in the camera image, 0..1 (0 = screen left). */
  x: number;
  y: number;
  /** Raw jawOpen blendshape, 0..1. */
  jaw: number;
  /** Head roll in radians, mirrored. */
  roll: number;
  blink: number;
  smile: number;
  /** Raised eyebrows, 0..1. */
  brow: number;
  /** Puckered or funnelled lips, 0..1. */
  pucker: number;
}

export interface Candy {
  x: number;
  y: number;
  kind: number;
  color: number;
  /** Seconds since the monster grabbed it; -1 while still on the belt. */
  swallow: number;
}

export interface State {
  phase: 'waiting' | 'play' | 'party';
  time: number;
  absent: number;
  score: number;
  round: number;
  /** The child's resting head height, learned when they arrive. */
  baseY: number;
  samples: number;
  monsterX: number;
  monsterY: number;
  mouth: number;
  /** 0..1: tentacles held high (eyebrows). */
  lift: number;
  /** 0..1: how lively the face is; fades when it holds still. */
  wiggle: number;
  /** Accumulated tentacle animation phase, so speed changes never jump. */
  wave: number;
  /** False after a bite until the mouth closes again, so eating means chomping. */
  ready: boolean;
  candies: Candy[];
  spawnWait: number;
  spawned: number;
}

export const EV = { ARRIVE: 1, LEAVE: 2, BITE: 4, SWALLOW: 8, PARTY: 16, AGAIN: 32 } as const;

export function createState(): State {
  return {
    phase: 'waiting', time: 0, absent: 0, score: 0, round: 0,
    baseY: 0.45, samples: 0, monsterX: 0, monsterY: 0.42, mouth: 0, lift: 0, wiggle: 0, wave: 0,
    ready: true, candies: [], spawnWait: 0, spawned: 0,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function mouthAmount(jaw: number): number {
  return clamp((jaw - 0.06) / 0.4, 0, 1);
}

/** Where the monster wants to be. Gains are high so small head movements cover the screen. */
export function monsterTarget(faceX: number, faceY: number, baseY: number, halfW: number): [number, number] {
  const reach = Math.max(0, halfW - 0.18);
  return [
    clamp((faceX - 0.5) * 2.4 * halfW, -reach, reach),
    clamp(0.42 + (faceY - baseY) * 2.6, 0.26, CANDY_Y - MOUTH_DROP),
  ];
}

export function step(s: State, input: FaceInput, dt: number, halfW: number, random = Math.random): number {
  let events = 0;
  s.time += dt;

  if (input.present) {
    s.absent = 0;
    if (s.phase === 'waiting') {
      s.phase = 'play';
      s.time = 0;
      s.samples = 0;
      s.score = 0;
      events |= EV.ARRIVE;
    }
    if (s.time < CALIBRATE_S && s.phase === 'play' && s.score === 0) {
      s.samples++;
      s.baseY += (clamp(input.y, 0.25, 0.7) - s.baseY) / s.samples;
    }
    const [tx, ty] = monsterTarget(input.x, input.y, s.baseY, halfW);
    const k = 1 - Math.exp(-dt * 14);
    const moved = Math.hypot(tx - s.monsterX, ty - s.monsterY) * k;
    s.monsterX += (tx - s.monsterX) * k;
    s.monsterY += (ty - s.monsterY) * k;
    const before = s.mouth;
    s.mouth += (mouthAmount(input.jaw) - s.mouth) * (1 - Math.exp(-dt * 22));
    s.lift += (clamp(input.brow * 1.6, 0, 1) - s.lift) * (1 - Math.exp(-dt * 8));
    // Any face pulling or head bobbing excites the tentacles.
    const change = (Math.abs(s.mouth - before) + moved * 3) / Math.max(dt, 1e-3);
    const lively = clamp(Math.max(input.smile, input.pucker, input.brow, change * 0.5), 0, 1);
    s.wiggle += (lively - s.wiggle) * (1 - Math.exp(-dt * (lively > s.wiggle ? 10 : 1.5)));
    if (s.mouth < 0.2) s.ready = true;
  } else {
    s.absent += dt;
    s.mouth *= Math.exp(-dt * 5);
    s.lift *= Math.exp(-dt * 3);
    s.wiggle *= Math.exp(-dt * 2);
    if (s.phase !== 'waiting' && s.absent > ABSENT_RESET_S) {
      s.phase = 'waiting';
      s.time = 0;
      s.score = 0;
      events |= EV.LEAVE;
    }
  }
  s.wave += dt * (2 + s.wiggle * 9 + (s.phase === 'party' ? 8 : 0));

  if (s.phase === 'party' && s.time > PARTY_S) {
    s.phase = 'play';
    // Past calibration: the same child keeps their resting height.
    s.time = CALIBRATE_S;
    s.score = 0;
    s.round++;
    events |= EV.AGAIN;
  }

  s.spawnWait -= dt;
  if (s.spawnWait <= 0 && s.phase !== 'party') {
    s.spawnWait = SPAWN_EVERY_S * (0.8 + random() * 0.5);
    s.candies.push({
      x: halfW + 0.12, y: CANDY_Y, kind: s.spawned++ % 4, color: Math.floor(random() * 5), swallow: -1,
    });
  }

  const mouthY = s.monsterY + MOUTH_DROP;
  for (let i = s.candies.length - 1; i >= 0; i--) {
    const c = s.candies[i];
    if (c.swallow >= 0) {
      const left = SWALLOW_S - c.swallow;
      c.swallow += dt;
      const t = Math.min(1, dt / Math.max(left, 1e-3));
      c.x += (s.monsterX - c.x) * t;
      c.y += (mouthY - c.y) * t;
      if (c.swallow >= SWALLOW_S) {
        s.candies.splice(i, 1);
        events |= EV.SWALLOW;
        if (s.phase === 'play') {
          s.score++;
          if (s.score >= GOAL) {
            s.phase = 'party';
            s.time = 0;
            events |= EV.PARTY;
          }
        }
      }
      continue;
    }
    c.x -= BELT_SPEED * dt;
    if (c.x < -halfW - 0.15) {
      s.candies.splice(i, 1);
      continue;
    }
    if (s.phase === 'play' && input.present && s.ready && s.mouth > 0.3 &&
        Math.hypot(c.x - s.monsterX, c.y - mouthY) < BITE_RADIUS) {
      c.swallow = 0;
      s.ready = false;
      events |= EV.BITE;
    }
  }
  return events;
}
