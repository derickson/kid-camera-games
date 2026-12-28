import { describe, expect, it } from 'vitest';
import {
  ABSENT_RESET_S, CANDY_Y, createState, EV, GOAL, monsterTarget, MOUTH_DROP, mouthAmount, PARTY_S, step,
  type FaceInput, type State,
} from '../src/monster/logic';

const face = (over: Partial<FaceInput> = {}): FaceInput => ({
  present: true, x: 0.5, y: 0.45, jaw: 0, roll: 0, blink: 0, smile: 0, brow: 0, pucker: 0, ...over,
});

function run(s: State, input: FaceInput, seconds: number, halfW = 0.8): number {
  let events = 0;
  for (let t = 0; t < seconds; t += 1 / 30) events |= step(s, input, 1 / 30, halfW, () => 0.5);
  return events;
}

/** Puts one candy right under a monster that has ducked to the belt. */
function served(s: State): FaceInput {
  const low = face({ y: s.baseY + 0.2 });
  run(s, low, 1);
  s.spawnWait = 99;
  s.candies = [{ x: s.monsterX, y: CANDY_Y, kind: 0, color: 0, swallow: -1 }];
  return low;
}

describe('monster feeding', () => {
  it('reaches the belt by ducking, in both orientations', () => {
    for (const halfW of [0.5, 0.8]) {
      const [left, low] = monsterTarget(0.1, 0.65, 0.45, halfW);
      expect(low + MOUTH_DROP).toBeCloseTo(CANDY_Y);
      expect(left).toBeLessThan(0);
      expect(Math.abs(left)).toBeLessThanOrEqual(halfW);
    }
  });

  it('eats only with an open mouth', () => {
    const s = createState();
    run(s, face(), 1);
    const low = served(s);
    expect(step(s, low, 1 / 30, 0.8) & EV.BITE).toBe(0);
    expect(run(s, { ...low, jaw: 0.6 }, 0.6) & EV.SWALLOW).toBeTruthy();
    expect(s.score).toBe(1);
    expect(mouthAmount(0.02)).toBe(0);
  });

  it('needs the mouth to close between bites', () => {
    const s = createState();
    run(s, face(), 1);
    const low = served(s);
    run(s, { ...low, jaw: 0.6 }, 0.6);
    s.candies = [{ x: s.monsterX, y: CANDY_Y, kind: 0, color: 0, swallow: -1 }];
    expect(step(s, { ...low, jaw: 0.6 }, 1 / 30, 0.8) & EV.BITE).toBe(0);
    run(s, low, 0.3);
    s.candies = [{ x: s.monsterX, y: CANDY_Y, kind: 0, color: 0, swallow: -1 }];
    expect(run(s, { ...low, jaw: 0.6 }, 0.3) & EV.BITE).toBeTruthy();
  });

  it('waves harder for a lively face and lifts tentacles with the eyebrows', () => {
    const s = createState();
    run(s, face(), 2);
    const still = s.wiggle;
    run(s, face({ smile: 0.9, brow: 0.8 }), 1);
    expect(s.wiggle).toBeGreaterThan(still + 0.5);
    expect(s.lift).toBeGreaterThan(0.9);
  });

  it('parties at the goal, then starts again', () => {
    const s = createState();
    run(s, face(), 1);
    s.score = GOAL - 1;
    const low = served(s);
    expect(run(s, { ...low, jaw: 0.6 }, 0.6) & EV.PARTY).toBeTruthy();
    expect(run(s, low, PARTY_S + 0.2) & EV.AGAIN).toBeTruthy();
    expect(s).toMatchObject({ phase: 'play', score: 0, round: 1 });
  });

  it('forgets a child only after they have been gone a while', () => {
    const s = createState();
    run(s, face(), 1);
    s.score = 3;
    run(s, face({ present: false }), ABSENT_RESET_S - 0.5);
    expect(s.score).toBe(3);
    expect(run(s, face({ present: false }), 1) & EV.LEAVE).toBeTruthy();
    expect(s.phase).toBe('waiting');
  });
});
