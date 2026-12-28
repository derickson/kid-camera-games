import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DIM } from '../src/suit/dims';
import { createSuit } from '../src/suit';
import { Rig, pushDepth } from '../src/suit/rig';
import { JOINT_NAMES, type JointName, type PlayerFrame } from '../src/types';

type V = [number, number, number];
const BASE: Record<JointName, V> = {
  shoulderL: [0.15, 0.4, 0], shoulderR: [-0.15, 0.4, 0],
  elbowL: [0.19, 0.17, 0], elbowR: [-0.19, 0.17, 0],
  wristL: [0.2, -0.05, 0.03], wristR: [-0.2, -0.05, 0.03],
  handL: [0.2, -0.12, 0.04], handR: [-0.2, -0.12, 0.04],
  hipL: [0.09, 0, 0], hipR: [-0.09, 0, 0],
  kneeL: [0.11, -0.36, 0], kneeR: [-0.11, -0.36, 0],
  ankleL: [0.12, -0.72, 0], ankleR: [-0.12, -0.72, 0],
  toeL: [0.13, -0.77, 0.1], toeR: [-0.13, -0.77, 0.1],
  head: [0, 0.6, 0],
};

const arms = (e: V, w: V, h: V): Partial<Record<JointName, V>> => ({
  elbowL: e, wristL: w, handL: h,
  elbowR: [-e[0], e[1], e[2]], wristR: [-w[0], w[1], w[2]], handR: [-h[0], h[1], h[2]],
});

function frame(joints: Partial<Record<JointName, V>> = {}, legConfidence = 1): PlayerFrame {
  const all = {} as PlayerFrame['joints'];
  for (const n of JOINT_NAMES) {
    all[n] = {
      pos: new Vector3(...(joints[n] ?? BASE[n])),
      confidence: /knee|ankle|toe/.test(n) ? legConfidence : 1,
    };
  }
  return {
    present: true, screenX: 0, lift: 0, joints: all,
    face: { canvas: null as unknown as HTMLCanvasElement, version: 0, valid: false, rotation: new Quaternion() },
  };
}

function settle(rig: Rig, f: PlayerFrame, steps = 180): Rig {
  for (let i = 0; i < steps; i++) rig.update(f, 1 / 60);
  return rig;
}

const allFinite = (rig: Rig) => {
  const poses = [rig.pelvis, rig.chest, rig.helmet];
  for (const s of ['L', 'R'] as const) {
    const a = rig.arms[s], l = rig.legs[s];
    poses.push(a.upper, a.fore, a.hand, l.thigh, l.shin, l.boot);
  }
  return poses.every((p) => [...p.p.toArray(), ...p.q.toArray()].every(Number.isFinite));
};

const boneLengths = (rig: Rig) => {
  for (const s of ['L', 'R'] as const) {
    const a = rig.arms[s], l = rig.legs[s];
    expect(a.shoulder.distanceTo(a.elbow)).toBeCloseTo(DIM.upperArm, 3);
    expect(a.elbow.distanceTo(a.wrist)).toBeCloseTo(DIM.forearm, 3);
    expect(l.hip.distanceTo(l.knee)).toBeCloseTo(DIM.thigh, 3);
    expect(l.knee.distanceTo(l.ankle)).toBeCloseTo(DIM.shin, 3);
  }
};

describe('suit rig', () => {
  it('keeps suit L at +x and stands on the floor', () => {
    const rig = settle(new Rig(), frame());
    expect(rig.arms.L.glove.x).toBeGreaterThan(0.25);
    expect(rig.arms.R.glove.x).toBeLessThan(-0.25);
    expect(rig.legs.L.ankle.x).toBeGreaterThan(0);
    expect(Math.min(rig.legs.L.ankle.y, rig.legs.R.ankle.y)).toBeCloseTo(DIM.ankleHeight, 4);
    boneLengths(rig);
  });

  it('T-pose', () => {
    const rig = settle(new Rig(), frame(arms([0.4, 0.4, 0], [0.65, 0.4, 0], [0.72, 0.4, 0])));
    const a = rig.arms.L;
    expect(a.wrist.x - a.shoulder.x).toBeCloseTo(DIM.upperArm + DIM.forearm, 2);
    expect(a.wrist.y).toBeCloseTo(a.shoulder.y, 2);
    boneLengths(rig);
  });

  it('arms up', () => {
    const rig = settle(new Rig(), frame(arms([0.2, 0.65, 0], [0.22, 0.9, 0], [0.23, 0.97, 0])));
    for (const s of ['L', 'R'] as const) {
      expect(rig.arms[s].glove.y).toBeGreaterThan(rig.helmet.p.y + 0.2);
      expect(Math.abs(rig.arms[s].glove.z)).toBeLessThan(0.1);
    }
  });

  it('hands on hips sit beside the waist, elbows out', () => {
    const rig = settle(new Rig(), frame(arms([0.36, 0.22, -0.02], [0.14, 0.05, 0.03], [0.09, 0.02, 0.05])));
    const a = rig.arms.L;
    expect(a.glove.y).toBeLessThan(rig.pelvis.p.y + 0.25);
    expect(a.glove.x).toBeGreaterThan(0.15);
    expect(a.elbow.x).toBeGreaterThan(a.wrist.x + 0.08);
    boneLengths(rig);
  });

  it('touching the face reaches the front of the helmet', () => {
    const rig = settle(new Rig(), frame(arms([0.22, 0.24, 0.13], [0.09, 0.47, 0.17], [0.07, 0.55, 0.17])));
    const g = rig.arms.L.glove;
    expect(g.distanceTo(rig.helmet.p)).toBeLessThan(0.45);
    expect(g.z).toBeGreaterThan(0.2);
    boneLengths(rig);
  });

  it('a fully straight arm is stable under noise', () => {
    const rig = new Rig();
    const straight = arms([0.4, 0.4, 0], [0.65, 0.4, 0], [0.72, 0.4, 0]);
    settle(rig, frame(straight));
    const previous = rig.arms.L.upper.q.clone();
    let worst = 0;
    for (let i = 0; i < 120; i++) {
      const n = i % 2 ? 0.004 : -0.004;
      rig.update(frame({ ...straight, wristL: [0.65, 0.4 + n, -n] }), 1 / 60);
      worst = Math.max(worst, previous.angleTo(rig.arms.L.upper.q));
      previous.copy(rig.arms.L.upper.q);
    }
    expect(worst).toBeLessThan(0.08);
  });

  it('does not pop while an arm sweeps through straight', () => {
    const rig = settle(new Rig(), frame(arms([0.4, 0.4, 0], [0.6, 0.55, 0], [0.65, 0.6, 0])));
    const previous = rig.arms.L.fore.q.clone();
    let worst = 0;
    for (let i = 0; i <= 90; i++) {
      const bend = 0.15 - (0.3 * i) / 90;
      rig.update(frame(arms([0.4, 0.4, 0], [0.63, 0.4 + bend, 0], [0.7, 0.4 + bend, 0])), 1 / 60);
      worst = Math.max(worst, previous.angleTo(rig.arms.L.fore.q));
      previous.copy(rig.arms.L.fore.q);
    }
    expect(worst).toBeLessThan(0.25);
  });

  it('ignores legs with low confidence and stands naturally', () => {
    const wild = frame({ kneeL: [0.6, 0.2, 0.4], ankleL: [0.9, 0.5, 0.4] }, 0);
    const rig = settle(new Rig(), wild);
    for (const s of ['L', 'R'] as const) {
      expect(rig.legs[s].ankle.y).toBeLessThan(0.17);
      expect(Math.abs(rig.legs[s].ankle.x)).toBeLessThan(0.3);
    }
  });

  it('squats by bending the legs, knees forward', () => {
    const rig = settle(new Rig(), frame({
      kneeL: [0.3, -0.19, 0.22], kneeR: [-0.3, -0.19, 0.22],
      ankleL: [0.27, -0.54, 0.05], ankleR: [-0.27, -0.54, 0.05],
    }));
    expect(rig.pelvis.p.y).toBeLessThan(0.85);
    expect(rig.legs.L.knee.z).toBeGreaterThan(rig.legs.L.ankle.z);
  });

  it('never bends a knee backwards', () => {
    const rig = settle(new Rig(), frame({ kneeL: [0.11, -0.33, -0.15], ankleL: [0.12, -0.66, 0.1] }));
    const { hip, knee, ankle } = rig.legs.L;
    const thigh = knee.clone().sub(hip), shin = ankle.clone().sub(knee);
    // Rotation about +x from thigh to shin must not be negative (shin swinging forward).
    expect(thigh.cross(shin).x).toBeGreaterThan(-1e-4);
  });

  it('keeps one boot on the floor with a knee up, and adds lift', () => {
    const f = frame({ kneeL: [0.16, -0.05, 0.32], ankleL: [0.17, -0.4, 0.27] });
    const rig = settle(new Rig(), f);
    expect(rig.legs.R.ankle.y).toBeCloseTo(DIM.ankleHeight, 3);
    expect(rig.legs.L.ankle.y).toBeGreaterThan(0.3);
    f.lift = 0.2;
    settle(rig, f);
    expect(rig.legs.R.ankle.y).toBeCloseTo(DIM.ankleHeight + 0.2, 3);
  });

  it('pushes a hand out of the torso', () => {
    expect(pushDepth(new Vector3(0, 0.25, 0), 0.07)).toBeGreaterThan(0.25);
    expect(pushDepth(new Vector3(0.45, 0.1, 0), 0.07)).toBe(0);
    const rig = settle(new Rig(), frame({
      elbowL: [0.2, 0.2, 0], wristL: [0.0, 0.25, -0.05], handL: [-0.06, 0.26, -0.06],
    }));
    const g = rig.arms.L.glove.clone().sub(rig.chest.p).applyQuaternion(rig.chest.q.clone().invert());
    expect(g.z).toBeGreaterThan(0.2);
  });

  it('keeps crossed gloves apart', () => {
    const rig = settle(new Rig(), frame({
      elbowL: [0.19, 0.17, 0.08], wristL: [-0.06, 0.27, 0.15], handL: [-0.12, 0.3, 0.15],
      elbowR: [-0.19, 0.17, 0.08], wristR: [0.06, 0.27, 0.15], handR: [0.12, 0.3, 0.15],
    }));
    expect(rig.arms.L.glove.distanceTo(rig.arms.R.glove)).toBeGreaterThan(0.09);
  });

  it('survives degenerate and NaN input', () => {
    const zero = frame(Object.fromEntries(JOINT_NAMES.map((n) => [n, [0, 0, 0]])));
    const rig = settle(new Rig(), zero, 30);
    expect(allFinite(rig)).toBe(true);
    const bad = frame(Object.fromEntries(JOINT_NAMES.map((n) => [n, [NaN, Infinity, NaN]])));
    bad.lift = NaN;
    bad.face.rotation.set(NaN, NaN, NaN, NaN);
    for (const n of JOINT_NAMES) bad.joints[n].confidence = NaN;
    settle(rig, bad, 30);
    rig.update(frame(), NaN);
    expect(allFinite(rig)).toBe(true);
  });

  it('relaxes when the player leaves', () => {
    const rig = settle(new Rig(), frame(arms([0.4, 0.4, 0], [0.65, 0.4, 0], [0.72, 0.4, 0])));
    const gone = frame(arms([0.4, 0.4, 0], [0.65, 0.4, 0], [0.72, 0.4, 0]));
    gone.present = false;
    settle(rig, gone, 240);
    expect(rig.arms.L.glove.y).toBeLessThan(1.0);
  });
});

describe('suit object', () => {
  it('assembles from hidden to the rest pose and reports world-space hands', () => {
    const suit = createSuit();
    suit.setAssembly(0);
    expect(suit.root.children.every((c) => !c.visible)).toBe(true);
    suit.setAssembly(1);
    for (const piece of suit.root.children) {
      expect(piece.visible).toBe(true);
      expect(piece.children[0].position.length()).toBe(0);
      expect(piece.children[0].scale.x).toBe(1);
    }
    suit.root.position.x = 2;
    const f = frame();
    for (let i = 0; i < 60; i++) suit.update(f, 1 / 60);
    const hand = suit.getHand('L', new Vector3());
    expect(hand.x).toBeGreaterThan(2.25);
    suit.dispose();
  });
});
