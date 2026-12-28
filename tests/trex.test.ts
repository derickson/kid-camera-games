import { describe, expect, it } from 'vitest';
import type { FaceInput } from '../src/monster/logic';
import {
  createState, EV, GOAL, headTarget, nextTreat, project, solveChain, step, twoBone, type State, type Treat,
} from '../src/trex/logic';

const face = (present = true): FaceInput => ({
  present, x: 0.5, y: 0.45, jaw: 0, roll: 0, blink: 0, smile: 0, brow: 0, pucker: 0,
});

function playing(): State {
  const s = createState();
  for (let i = 0; i < 60; i++) step(s, face(), 1 / 30, 0.8, () => 0.5);
  s.treats = [];
  s.spawnWait = 99;
  return s;
}

const treat = (s: State, z: number): Treat => ({ kind: 'fruit', x: s.headX, y: s.headY, z, color: 0, taken: -1 });

describe('T. rex munch', () => {
  it('shrinks things toward the vanishing point as they recede', () => {
    const near = project(0.4, 0.9, 1), far = project(0.4, 0.9, 4);
    expect(far.x).toBeLessThan(near.x);
    expect(far.y).toBeLessThan(near.y);
    expect(far.scale).toBeLessThan(near.scale);
  });

  it('keeps the head on screen in both orientations', () => {
    for (const halfW of [0.5, 0.8]) expect(Math.abs(headTarget(1, 0.9, 0.45, halfW)[0])).toBeLessThan(halfW);
  });

  it('takes a treat only when it reaches the head', () => {
    const s = playing();
    s.treats = [treat(s, 0.7)];
    expect(step(s, face(), 1 / 60, 0.8) & EV.EAT).toBe(0);
    let events = 0;
    for (let i = 0; i < 90; i++) events |= step(s, face(), 1 / 30, 0.8);
    expect(events & EV.EAT).toBeTruthy();
    expect(s.score).toBe(1);
  });

  it('sends the baby to the side of the soonest treat', () => {
    const s = playing();
    s.treats = [{ ...treat(s, 0.9), x: -0.4 }, { ...treat(s, 0.6), x: 0.4 }];
    expect(nextTreat(s)!.x).toBe(-0.4);
    for (let i = 0; i < 20; i++) step(s, face(), 1 / 60, 0.8);
    expect(s.babyX).toBeLessThan(s.bodyX);
  });

  it('parties at the goal and resets after the child leaves', () => {
    const s = playing();
    s.score = GOAL - 1;
    s.treats = [{ ...treat(s, 1), kind: 'balloon' }];
    expect(step(s, face(), 1 / 60, 0.8)).toBe(EV.FREE | EV.PARTY);
    let events = 0;
    for (let i = 0; i < 120; i++) events |= step(s, face(false), 1 / 30, 0.8);
    expect(events & EV.LEAVE).toBeTruthy();
    expect(s.score).toBe(0);
  });

  it('solves a knee that keeps both bone lengths', () => {
    const root = { x: 0, y: 0 }, target = { x: 0.1, y: 0.2 };
    const knee = twoBone(root, target, 0.15, 0.15, 1);
    expect(Math.hypot(knee.x, knee.y)).toBeCloseTo(0.15);
    expect(Math.hypot(knee.x - target.x, knee.y - target.y)).toBeCloseTo(0.15);
  });

  it('bends the neck chain from the chest to the head', () => {
    const chain = Array.from({ length: 5 }, (_, i) => ({ x: 0, y: -i * 0.05 }));
    solveChain(chain, { x: 0, y: 0 }, { x: 0.12, y: -0.1 }, 0.05);
    expect(chain[0]).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(chain[4].x - 0.12, chain[4].y + 0.1)).toBeLessThan(0.01);
    for (let i = 1; i < 5; i++) expect(Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y)).toBeCloseTo(0.05);
  });
});
