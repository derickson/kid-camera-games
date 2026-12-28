import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  ABSENT_RESET_S, CELEBRATE_S, createMachine, EV, GOAL, POSE_AT, POSE_HOLD_S, POSE_TIMEOUT_S, stepMachine, SUITUP_S,
  type Machine,
} from '../src/game/machine';
import { judgePose, legsVisible, POSES, type Joints } from '../src/game/poses';
import { isTouching, SHOULDER_Y, spawnPosition, visibleBounds, type Bounds } from '../src/game/spawn';
import { JOINT_NAMES } from '../src/types';

/** Steps in 0.1 s ticks and ORs the events together. */
function run(m: Machine, seconds: number, present = true, matched = false): number {
  let events = 0;
  for (let t = 0; t < seconds - 1e-9; t += 0.1) events |= stepMachine(m, 0.1, present, 0, matched);
  return events;
}

function playing(): Machine {
  const m = createMachine();
  run(m, SUITUP_S + 0.3);
  expect(m.phase).toBe('play');
  return m;
}

describe('phase machine', () => {
  it('goes attract -> suitup -> play', () => {
    const m = createMachine();
    expect(run(m, 5, false)).toBe(0);
    expect(stepMachine(m, 0.1, true, 0, false)).toBe(EV.SUITUP);
    run(m, SUITUP_S - 0.5);
    expect(m.phase).toBe('suitup');
    expect(run(m, 0.8) & EV.PLAY).toBeTruthy();
  });

  it('ignores short dropouts without restarting suit-up', () => {
    const m = createMachine();
    run(m, 2);
    const before = m.time;
    expect(run(m, ABSENT_RESET_S - 0.5, false)).toBe(0);
    expect(stepMachine(m, 0.1, true, 0, false)).toBe(0);
    expect(m.phase).toBe('suitup');
    expect(m.time).toBeCloseTo(before + 0.1);
  });

  it('resets to attract from every phase after a long absence', () => {
    for (const setup of [
      (m: Machine) => run(m, 1),
      (m: Machine) => run(m, SUITUP_S + 0.3),
      (m: Machine) => {
        run(m, SUITUP_S + 0.3);
        m.pose = 'finished';
        stepMachine(m, 0.1, true, GOAL, false);
      },
    ]) {
      const m = createMachine();
      setup(m);
      expect(run(m, ABSENT_RESET_S + 0.3, false)).toBe(EV.ATTRACT);
      expect(m).toMatchObject({ phase: 'attract', score: 0, pose: 'waiting' });
    }
  });

  it('offers a pose halfway, then celebrates and advances the world', () => {
    const m = playing();
    expect(stepMachine(m, 0.1, true, POSE_AT, false)).toBe(EV.POSE_START);
    expect(run(m, POSE_HOLD_S + 0.2, true, true)).toBe(EV.POSE_DONE);
    expect(stepMachine(m, 0.1, true, GOAL, false)).toBe(EV.CELEBRATE);
    expect(m.score).toBe(GOAL);
    expect(run(m, CELEBRATE_S + 0.2)).toBe(EV.PLAY | EV.ADVANCE);
    expect(m).toMatchObject({ phase: 'play', score: 0, pose: 'waiting' });
  });

  it('skips a pose kindly after the timeout and drains the ring slowly', () => {
    const m = playing();
    stepMachine(m, 0.1, true, POSE_AT, false);
    run(m, 0.6, true, true);
    const held = m.hold;
    run(m, 0.4, true, false);
    expect(m.hold).toBeGreaterThan(0);
    expect(m.hold).toBeLessThan(held);
    expect(run(m, POSE_TIMEOUT_S)).toBe(EV.POSE_SKIP);
    expect(m.phase).toBe('play');
  });

  it('does not count treasures during a pose', () => {
    const m = playing();
    stepMachine(m, 0.1, true, POSE_AT, false);
    stepMachine(m, 0.1, true, 2, false);
    expect(m.score).toBe(POSE_AT);
  });
});

type ArmShape = [elbowX: number, elbowY: number, wristX: number, wristY: number];
const DOWN: ArmShape = [0.04, -0.2, 0.06, -0.4];
const UP: ArmShape = [0.05, 0.22, 0.05, 0.42];
const OUT: ArmShape = [0.22, 0, 0.42, 0.02];
const WAVE: ArmShape = [0.2, -0.04, 0.22, 0.18];

/** A child-sized skeleton; L is on screen right (+x). Offsets are relative to each shoulder. */
function body(left: ArmShape, right: ArmShape, feet = 0.09, legConfidence = 1, scale = 1): Joints {
  const j = {} as Joints;
  for (const n of JOINT_NAMES) j[n] = { pos: new Vector3(), confidence: 1 };
  for (const [side, s, arm] of [['L', 1, left], ['R', -1, right]] as const) {
    j[`shoulder${side}`].pos.set(s * 0.15, 0.4, 0).multiplyScalar(scale);
    j[`elbow${side}`].pos.set(s * (0.15 + arm[0]), 0.4 + arm[1], 0).multiplyScalar(scale);
    j[`wrist${side}`].pos.set(s * (0.15 + arm[2]), 0.4 + arm[3], 0).multiplyScalar(scale);
    j[`hip${side}`].pos.set(s * 0.09, 0, 0).multiplyScalar(scale);
    j[`ankle${side}`] = { pos: new Vector3(s * feet, -0.6, 0).multiplyScalar(scale), confidence: legConfidence };
  }
  return j;
}

describe('pose judging', () => {
  it('matches nothing when standing relaxed', () => {
    for (const id of POSES) expect(judgePose(id, body(DOWN, DOWN))).toBe(false);
  });

  it('works at child and adult sizes', () => {
    for (const scale of [0.75, 1, 1.4]) {
      expect(judgePose('reach', body(UP, UP, 0.09, 1, scale))).toBe(true);
      expect(judgePose('star', body(OUT, OUT, 0.3, 1, scale))).toBe(true);
    }
  });

  it('needs legs apart for a star only when the legs are visible', () => {
    expect(judgePose('star', body(OUT, OUT, 0.09))).toBe(false);
    expect(judgePose('star', body(OUT, OUT, 0.09, 0.2))).toBe(true);
    expect(legsVisible(body(OUT, OUT, 0.09, 0.2))).toBe(false);
  });

  it('takes a superhero with either arm, but not both', () => {
    expect(judgePose('hero', body(UP, DOWN))).toBe(true);
    expect(judgePose('hero', body(DOWN, UP))).toBe(true);
    expect(judgePose('hero', body(UP, UP))).toBe(false);
  });

  it('accepts a raised forearm as a wave', () => {
    expect(judgePose('wave', body(WAVE, DOWN))).toBe(true);
    expect(judgePose('wave', body(DOWN, WAVE))).toBe(true);
    expect(judgePose('wave', body(OUT, DOWN))).toBe(false);
  });

  it('ignores guessed wrists', () => {
    const j = body(UP, UP);
    j.wristL.confidence = 0.1;
    expect(judgePose('reach', j)).toBe(false);
  });
});

describe('collectible placement', () => {
  /** Mirrors the integrator's framing. */
  function bounds(aspect: number): Bounds {
    const tan = Math.tan((16 * Math.PI) / 180);
    const camZ = Math.max(2.75 / 2 / tan, 1 / (tan * aspect));
    return visibleBounds({ halfW: 0, minY: 0, maxY: 0 }, 32, aspect, 1.2, camZ, -0.05 / camZ, 0.2);
  }

  it('stays visible, reachable and clear of the body in both orientations', () => {
    const out = { x: 0, y: 0 };
    for (const aspect of [1.6, 0.625, 0.5625]) {
      const b = bounds(aspect);
      const walk = 0.8 * Math.min(1, aspect);
      for (const rootX of [-walk, 0, walk]) {
        for (const side of [-1, 1]) {
          for (let u = 0; u <= 1; u += 0.25) {
            for (let v = 0; v <= 1; v += 0.125) {
              spawnPosition(out, rootX, side, u, v, b);
              expect(Math.abs(out.x)).toBeLessThan(b.halfW);
              expect(out.y).toBeGreaterThanOrEqual(b.minY);
              expect(out.y).toBeLessThanOrEqual(b.maxY);
              const dx = Math.abs(out.x - rootX);
              expect(dx).toBeGreaterThanOrEqual(out.y > 1.98 ? 0.3 : 0.5);
              // Within an arm (plus touch radius) of the nearer shoulder.
              expect(Math.hypot(dx - 0.28, out.y - SHOULDER_Y)).toBeLessThan(0.86);
            }
          }
        }
      }
    }
  });

  it('touches with a forgiving radius', () => {
    expect(isTouching(0, 0, 0.14, 0.14)).toBe(true);
    expect(isTouching(0, 0, 0.21, 0)).toBe(false);
  });
});
