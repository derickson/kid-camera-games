import { Quaternion, Matrix4, Euler, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, createDemoState, demoMotion } from '../src/tracking/demoMotion';
import {
  LiftEstimator, Presence, brightnessGain, faceRotationFromMatrix, faceTransform, headBox,
  jointsFromPose, type HeadBox, type Lm,
} from '../src/tracking/math';
import { OneEuro } from '../src/tracking/oneEuro';
import { JOINT_NAMES } from '../src/types';

const DT = 1 / 30;
const blank = (): Lm[] => Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));

describe('OneEuro', () => {
  it('calms noise when still', () => {
    const f = new OneEuro(1.2, 3);
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const out = f.filter(i % 2 ? 0.01 : -0.01, DT);
      if (i > 30) worst = Math.max(worst, Math.abs(out));
    }
    expect(worst).toBeLessThan(0.0035);
  });

  it('keeps up with a quick wave', () => {
    const f = new OneEuro(1.2, 3);
    let error = 0;
    for (let i = 0; i < 120; i++) {
      const v = 0.3 * Math.sin(2 * Math.PI * 1.5 * i * DT);
      const out = f.filter(v, DT);
      if (i > 30) error = Math.max(error, Math.abs(out - v));
    }
    expect(error).toBeLessThan(0.11);
  });
});

describe('jointsFromPose', () => {
  it("drives suit L from the child's right side, mirrored and hip-relative", () => {
    const world = blank().map((p) => ({ ...p, x: 0, y: 0, z: 0 }));
    // The child's right wrist: image left, above the hips, nearer the camera.
    world[16] = { x: -0.5, y: -0.3, z: -0.2, visibility: 1 };
    const norm = blank();
    norm[16] = { x: -0.1, y: 0.5, z: 0, visibility: 1 };
    const pos = new Float32Array(JOINT_NAMES.length * 3);
    const conf = new Float32Array(JOINT_NAMES.length);
    jointsFromPose(world, norm, pos, conf);
    const i = JOINT_NAMES.indexOf('wristL');
    [0.5, 0.3, 0.2].forEach((v, k) => expect(pos[i * 3 + k]).toBeCloseTo(v));
    expect(conf[i]).toBeCloseTo(0.3);
    expect(conf[JOINT_NAMES.indexOf('wristR')]).toBe(1);
  });
});

describe('face rotation', () => {
  // Input matrices are in MediaPipe camera space: x image right, y up, z toward the camera.
  const convert = (x: number, y: number, z: number, scale = 1) => {
    const m = new Matrix4().makeRotationFromEuler(new Euler(x, y, z));
    m.scale(new Vector3(scale, scale, scale)).setPosition(3, 4, -40);
    return faceRotationFromMatrix(m.toArray(), new Quaternion());
  };
  const forward = (q: Quaternion) => new Vector3(0, 0, 1).applyQuaternion(q);
  const up = (q: Quaternion) => new Vector3(0, 1, 0).applyQuaternion(q);

  it('turning to the child’s own right (image left) looks screen right', () => {
    expect(forward(convert(0, -0.5, 0)).x).toBeGreaterThan(0.4);
  });
  it('tilting toward screen right (image left) tilts screen right', () => {
    expect(up(convert(0, 0, 0.4)).x).toBeGreaterThan(0.3);
  });
  it('looking up is up', () => {
    expect(forward(convert(-0.4, 0, 0)).y).toBeGreaterThan(0.3);
  });
  it('ignores scale and translation', () => {
    expect(convert(0, 0, 0, 1.3).angleTo(new Quaternion())).toBeCloseTo(0);
  });
});

describe('faceTransform', () => {
  const apply = (t: number[], x: number, y: number) => [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]];

  it('centres, mirrors, levels and scales', () => {
    const angle = 0.3;
    const t = faceTransform(600, 300, angle, 200, 512, 0.8, []);
    expect(apply(t, 600, 300).map(Math.round)).toEqual([256, 256]);
    // A point toward the image-right eye along the tilted eye line ends up level, on the left.
    const [x, y] = apply(t, 600 + 100 * Math.cos(angle), 300 + 100 * Math.sin(angle));
    expect(y).toBeCloseTo(256);
    expect(x).toBeCloseTo(256 - 100 * ((512 * 0.8) / 200));
    // "Down the face" stays down.
    const chin = apply(t, 600 - 100 * Math.sin(angle), 300 + 100 * Math.cos(angle));
    expect(chin[0]).toBeCloseTo(256);
    expect(chin[1]).toBeCloseTo(256 + 0.4 * 512);
  });
});

describe('headBox', () => {
  const head: HeadBox = { cx: 0, cy: 0, width: 0, angle: 0 };
  const person = () => {
    const n = blank();
    n[11] = { x: 0.6, y: 0.5, z: 0, visibility: 1 };
    n[12] = { x: 0.4, y: 0.5, z: 0, visibility: 1 };
    n[23] = { x: 0.55, y: 0.8, z: 0, visibility: 1 };
    n[24] = { x: 0.45, y: 0.8, z: 0, visibility: 1 };
    for (let i = 0; i <= 10; i++) n[i] = { x: 0.5, y: 0.3, z: 0, visibility: 1 };
    return n;
  };

  it('stays sensibly sized when ears and eyes collapse in profile', () => {
    expect(headBox(person(), 1280, 720, head)).toBe(true);
    expect(head.width).toBeGreaterThan(80);
    expect(head.width).toBeLessThan(200);
  });
  it('rejects an invisible or off-screen head', () => {
    const n = person();
    n[0].y = -0.3;
    expect(headBox(n, 1280, 720, head)).toBe(false);
  });
});

describe('Presence', () => {
  it('appears after 0.3 s and leaves after 1.2 s', () => {
    const p = new Presence();
    const run = (good: boolean, seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 100); i++) p.update(good, 0.01);
      return p.present;
    };
    expect(run(true, 0.25)).toBe(false);
    expect(run(true, 0.1)).toBe(true);
    expect(run(false, 1.1)).toBe(true);
    expect(run(true, 0.05)).toBe(true);
    expect(run(false, 1.1)).toBe(true);
    expect(run(false, 0.15)).toBe(false);
  });
});

describe('LiftEstimator', () => {
  it('reads jumps and crouches in metres and clamps', () => {
    const l = new LiftEstimator();
    for (let i = 0; i < 60; i++) l.update(400, 100, 0.4, DT);
    expect(l.update(350, 100, 0.4, DT)).toBeCloseTo(0.2, 2);
    expect(l.update(450, 100, 0.4, DT)).toBeCloseTo(-0.2, 2);
    expect(l.update(100, 100, 0.4, DT)).toBe(0.6);
  });
});

describe('brightnessGain', () => {
  it('lifts dark rooms only, within bounds', () => {
    expect(brightnessGain(130)).toBe(1);
    expect(brightnessGain(70)).toBeCloseTo(100 / 70);
    expect(brightnessGain(10)).toBe(1.8);
    expect(brightnessGain(250)).toBe(0.8);
  });
});

describe('demo motion', () => {
  it('is continuous, loops, and keeps suit L on screen right', () => {
    const a = createDemoState();
    const b = createDemoState();
    let jump = 0;
    let previous = demoMotion(0, a).pos.wristL.slice();
    for (let t = DT / 2; t < LOOP_SECONDS * 2; t += DT / 2) {
      demoMotion(t, a);
      jump = Math.max(jump, Math.hypot(...a.pos.wristL.map((v, i) => v - previous[i])));
      previous = a.pos.wristL.slice();
      expect(a.pos.shoulderL[0]).toBeGreaterThan(a.pos.shoulderR[0]);
    }
    expect(jump).toBeLessThan(0.12);
    expect(demoMotion(1, a)).toEqual(demoMotion(1 + LOOP_SECONDS, b));
  });
});
