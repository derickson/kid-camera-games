import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createState, dinoX, EV, GOAL, GROUND_Y, NECK, NECK_Y, neckPoint, plantTree, readArm, step,
} from '../src/dino/logic';
import { JOINT_NAMES, type PlayerFrame } from '../src/types';

function joints(left: [number, number], right: [number, number] = [0, -0.4]): PlayerFrame['joints'] {
  const j = {} as PlayerFrame['joints'];
  for (const n of JOINT_NAMES) j[n] = { pos: new Vector3(), confidence: 1 };
  for (const [side, s, [x, y]] of [['L', 1, left], ['R', -1, right]] as const) {
    j[`shoulder${side}`].pos.set(s * 0.15, 0.4, 0);
    j[`elbow${side}`].pos.set(s * (0.15 + x / 2), 0.4 + y / 2, 0);
    j[`wrist${side}`].pos.set(s * (0.15 + x), 0.4 + y, 0);
  }
  return j;
}

describe('brontosaurus neck', () => {
  it('uses whichever arm is raised, and either arm points forward', () => {
    expect(readArm(joints([0.1, 0.4]), 'R')!.side).toBe('L');
    const other = readArm(joints([0, -0.4], [0.3, 0.3]), 'L')!;
    expect(other.side).toBe('R');
    expect(other.arm.handX).toBeGreaterThan(0.6);
  });

  it('reaches high with a raised arm and stays above ground with a lowered one', () => {
    expect(neckPoint(0, 1, 0, 0.22)[1]).toBeCloseTo(NECK_Y - NECK);
    expect(neckPoint(0, -1, 0, 0.22)[1]).toBeLessThan(GROUND_Y);
  });

  it('hangs every fruit within reach of the neck', () => {
    let n = 0;
    const random = () => (n = (n + 0.137) % 1);
    for (let i = 0; i < 40; i++) {
      for (const f of plantTree(0, random).fruit) {
        expect(f.y).toBeGreaterThanOrEqual(NECK_Y - NECK);
        expect(f.y).toBeLessThan(NECK_Y - NECK * 0.3);
      }
    }
  });

  it('eats a fruit the head touches, parties at the goal and resets when the child leaves', () => {
    const s = createState();
    const up = joints([0.15, 0.4]);
    for (let i = 0; i < 60; i++) step(s, true, up, 1 / 30, 0.8, () => 0.5);
    s.score = GOAL - 1;
    s.trees = [{ x: s.headX, seed: 0, fruit: [{ dx: 0, y: s.headY, kind: 0, eaten: false }] }];
    expect(step(s, true, up, 1 / 60, 0.8) & (EV.BITE | EV.PARTY)).toBe(EV.BITE | EV.PARTY);
    let events = 0;
    for (let i = 0; i < 120; i++) events |= step(s, false, up, 1 / 30, 0.8);
    expect(events & EV.LEAVE).toBeTruthy();
    expect(s).toMatchObject({ phase: 'waiting', score: 0 });
    expect(dinoX(0.5)).toBeGreaterThan(-0.5);
  });
});
