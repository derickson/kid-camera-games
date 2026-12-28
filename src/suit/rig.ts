/** Pure retargeting math: PlayerFrame in, rigid segment transforms (suit-local) out. No rendering. */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { JointName, PlayerFrame, Side } from '../types';
import { DIM } from './dims';

const SIDES = ['L', 'R'] as const;
const names = (side: Side) => ({
  shoulder: `shoulder${side}`, elbow: `elbow${side}`, wrist: `wrist${side}`, hand: `hand${side}`,
  hip: `hip${side}`, knee: `knee${side}`, ankle: `ankle${side}`,
} as const);
const JOINT = { L: names('L'), R: names('R') };

export interface Pose { p: Vector3; q: Quaternion }
const pose = (): Pose => ({ p: new Vector3(), q: new Quaternion() });

export interface ArmPose {
  upper: Pose; fore: Pose; hand: Pose;
  shoulder: Vector3; elbow: Vector3; wrist: Vector3; glove: Vector3;
}
export interface LegPose {
  thigh: Pose; shin: Pose; boot: Pose;
  hip: Vector3; knee: Vector3; ankle: Vector3;
}

const armPose = (): ArmPose => ({
  upper: pose(), fore: pose(), hand: pose(),
  shoulder: new Vector3(), elbow: new Vector3(), wrist: new Vector3(), glove: new Vector3(),
});
const legPose = (): LegPose => ({
  thigh: pose(), shin: pose(), boot: pose(),
  hip: new Vector3(), knee: new Vector3(), ankle: new Vector3(),
});

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const finite = (x: number, fallback = 0) => (Number.isFinite(x) ? x : fallback);
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const IDENTITY = new Quaternion();

/** Writes the unit vector a->b into out; returns false (out untouched) for degenerate input. */
function direction(out: Vector3, a: Vector3, b: Vector3): boolean {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  const l = Math.hypot(x, y, z);
  if (!(l > 1e-4) || !Number.isFinite(l)) return false;
  out.set(x / l, y / l, z / l);
  return true;
}

const sq = new Quaternion();
const sqI = new Quaternion();
/** Rotates unit vector `from` toward unit vector `to` by fraction t. out may alias from. */
function slerpDir(out: Vector3, from: Vector3, to: Vector3, t: number): Vector3 {
  sq.setFromUnitVectors(from, to);
  sqI.identity().slerp(sq, t);
  return out.copy(from).applyQuaternion(sqI).normalize();
}

/** Ellipsoids (chest-local) that gloves and forearms must stay in front of. */
const SOLIDS = [
  { x: 0, y: 0.23, z: 0.0, a: 0.245, b: 0.28, c: 0.21 }, // hard upper torso
  { x: 0, y: DIM.helmetY, z: DIM.helmetZ, a: DIM.helmet.x, b: DIM.helmet.y, c: DIM.helmet.z + 0.01 },
  { x: 0, y: -0.09, z: 0.0, a: 0.2, b: 0.2, c: 0.17 }, // hips
];

/** How far (+z) a chest-local point of radius r must move to clear the suit body. */
export function pushDepth(p: Vector3, r: number): number {
  let push = 0;
  for (const s of SOLIDS) {
    const dx = (p.x - s.x) / (s.a + r), dy = (p.y - s.y) / (s.b + r);
    const e = dx * dx + dy * dy;
    if (e >= 1) continue;
    const surface = s.z + (s.c + r) * Math.sqrt(1 - e * e);
    const zmin = lerp(-0.45, surface, smoothstep(0, 0.3, 1 - e));
    push = Math.max(push, zmin - p.z);
  }
  return push;
}

interface ArmState {
  u: Vector3; f: Vector3; h: Vector3;
  /** Twist reference: the upper arm's front axis. */
  front: Vector3;
  /** Measurement confidence weight and end-effector (reach-mapping) weight, damped. */
  w: number; hw: number; prop: number;
  /** Target wrist from proportional mapping, chest-local. */
  reach: Vector3;
}
interface LegState { t: Vector3; s: Vector3; wk: number; wa: number }

export class Rig {
  readonly pelvis = pose();
  readonly chest = pose();
  readonly helmet = pose();
  /** Face plane orientation relative to the helmet. */
  readonly face = new Quaternion();
  readonly arms: Record<Side, ArmPose> = { L: armPose(), R: armPose() };
  readonly legs: Record<Side, LegPose> = { L: legPose(), R: legPose() };

  private presence = 0;
  private time = 0;
  private lift = 0;
  private torso = { yawP: 0, rollP: 0, yawC: 0, rollC: 0, pitch: 0 };
  private head = { yaw: 0, pitch: 0, roll: 0 };
  private armState: Record<Side, ArmState>;
  private legState: Record<Side, LegState>;

  // scratch
  private a = new Vector3(); private b = new Vector3(); private c = new Vector3();
  private d = new Vector3(); private m = new Vector3(); private n = new Vector3();
  private u = new Vector3(); private f = new Vector3(); private h = new Vector3();
  private shMid = new Vector3(); private hipMid = new Vector3();
  private qa = new Quaternion(); private qb = new Quaternion(); private qInv = new Quaternion();
  private qChild = new Quaternion();
  private euler = new Euler();
  private mat = new Matrix4();

  constructor() {
    const arm = (s: number): ArmState => ({
      u: new Vector3(s * 0.25, -1, 0.02).normalize(),
      f: new Vector3(s * 0.08, -1, 0.16).normalize(),
      h: new Vector3(s * 0.02, -1, 0.14).normalize(),
      front: new Vector3(0, 0, 1),
      w: 0, hw: 0, prop: 0, reach: new Vector3(),
    });
    const leg = (s: number): LegState => ({
      t: new Vector3(s * 0.07, -1, 0.02).normalize(),
      s: new Vector3(s * 0.02, -1, -0.02).normalize(),
      wk: 0, wa: 0,
    });
    this.armState = { L: arm(1), R: arm(-1) };
    this.legState = { L: leg(1), R: leg(-1) };
    this.update(null, 0);
  }

  update(frame: PlayerFrame | null, dtIn: number): void {
    const dt = clamp(finite(dtIn), 0, 0.1);
    this.time += dt;
    const present = frame?.present ? 1 : 0;
    this.presence += (present - this.presence) * damp(3.5, dt);
    this.updateTorso(frame, dt);
    this.updateArm('L', 1, frame, dt);
    this.updateArm('R', -1, frame, dt);
    this.separateHands();
    this.updateLegs(frame, dt);
    this.updateHead(frame, dt);
  }

  private conf(frame: PlayerFrame, name: JointName): number {
    return clamp(finite(frame.joints[name].confidence), 0, 1);
  }

  private updateTorso(frame: PlayerFrame | null, dt: number): void {
    let yawP = 0, rollP = 0, yawC = 0, rollC = 0, pitch = 0;
    if (frame) {
      const j = frame.joints;
      const wp = this.presence;
      const hipW = smoothstep(0.3, 0.7, Math.min(this.conf(frame, 'hipL'), this.conf(frame, 'hipR')));
      const shW = smoothstep(0.2, 0.6, Math.min(this.conf(frame, 'shoulderL'), this.conf(frame, 'shoulderR')));
      let shYaw = 0, shRoll = 0;
      if (direction(this.a, j.shoulderR.pos, j.shoulderL.pos) && this.a.x > 0.2) {
        shYaw = Math.atan2(-this.a.z, this.a.x);
        shRoll = Math.asin(clamp(this.a.y, -1, 1));
      }
      let hipYaw = shYaw * 0.5, hipRoll = 0;
      if (direction(this.a, j.hipR.pos, j.hipL.pos) && this.a.x > 0.2) {
        hipYaw = lerp(hipYaw, Math.atan2(-this.a.z, this.a.x), hipW);
        hipRoll = Math.asin(clamp(this.a.y, -1, 1)) * hipW;
      }
      this.shMid.addVectors(j.shoulderL.pos, j.shoulderR.pos).multiplyScalar(0.5);
      this.hipMid.addVectors(j.hipL.pos, j.hipR.pos).multiplyScalar(0.5);
      let lean = 0, bend = 0;
      if (direction(this.a, this.hipMid, this.shMid) && this.a.y > 0.2) {
        lean = -Math.atan2(this.a.x, this.a.y);
        bend = Math.atan2(this.a.z, this.a.y);
      }
      yawP = clamp(hipYaw * 0.5, -0.5, 0.5) * wp;
      rollP = clamp(hipRoll * 0.7, -0.2, 0.2) * wp;
      yawC = clamp(clamp(shYaw * 0.6, -0.65, 0.65), yawP - 0.45, yawP + 0.45) * shW * wp;
      rollC = clamp(lerp(shRoll, (lean + shRoll * 0.4) / 1.1, hipW), -0.45, 0.45) * shW * wp;
      pitch = clamp(bend * 0.45, -0.18, 0.45) * hipW * wp;
    }
    const k = damp(9, dt);
    const t = this.torso;
    t.yawP += (finite(yawP) - t.yawP) * k;
    t.rollP += (finite(rollP) - t.rollP) * k;
    t.yawC += (finite(yawC) - t.yawC) * k;
    t.rollC += (finite(rollC) - t.rollC) * k;
    t.pitch += (finite(pitch) - t.pitch) * k;
    this.pelvis.q.setFromEuler(this.euler.set(0, t.yawP, t.rollP, 'YXZ'));
    const breath = Math.sin(this.time * 1.7);
    this.chest.q.setFromEuler(this.euler.set(t.pitch + breath * 0.006, t.yawC, t.rollC, 'YXZ'));
  }

  /** Chest position depends on the pelvis height, which the legs decide. */
  private placeChest(): void {
    this.chest.p.set(0, DIM.waist, 0).applyQuaternion(this.pelvis.q).add(this.pelvis.p);
    this.chest.p.y += Math.sin(this.time * 1.7) * 0.003;
    this.helmet.p.set(0, DIM.helmetY, DIM.helmetZ).applyQuaternion(this.chest.q).add(this.chest.p);
  }

  // Arms are solved in chest-local space, then moved to suit space once the pelvis is placed.
  private updateArm(side: Side, s: number, frame: PlayerFrame | null, dt: number): void {
    const st = this.armState[side];
    const out = this.arms[side];
    this.qInv.copy(this.chest.q).invert();

    const t = this.time;
    const iu = this.a.set(s * (0.25 + 0.012 * Math.sin(t * 1.3)), -1, 0.02).normalize();
    const iF = this.b.set(s * 0.08, -1, 0.16 + 0.02 * Math.sin(t * 1.1 + s)).normalize();
    const u = this.u.copy(iu), f = this.f.copy(iF), h = this.h.copy(iF);

    let w = 0, hw = 0, prop = 0;
    if (frame) {
      const j = frame.joints;
      const S = j[JOINT[side].shoulder], E = j[JOINT[side].elbow], W = j[JOINT[side].wrist], H = j[JOINT[side].hand];
      w = smoothstep(0.15, 0.55, Math.min(this.conf(frame, JOINT[side].elbow), this.conf(frame, JOINT[side].wrist)));
      hw = smoothstep(0.15, 0.55, this.conf(frame, JOINT[side].hand));
      w *= this.presence;
      st.w += (w - st.w) * damp(8, dt);
      st.hw += (hw - st.hw) * damp(8, dt);
      if (direction(this.c, S.pos, E.pos)) slerpDir(u, iu, this.c, st.w);
      if (direction(this.c, E.pos, W.pos)) slerpDir(f, iF, this.c, st.w);
      h.copy(f);
      if (direction(this.c, W.pos, H.pos)) {
        // A glove cannot fold back onto its forearm.
        if (this.c.dot(f) < 0.25) slerpDir(this.c, f, this.c, 0.5);
        slerpDir(h, f, this.c, st.hw * st.w);
      }
      prop = this.reachTarget(side, frame, st.reach) * st.w;
    } else {
      st.w = 0;
    }
    st.prop += (prop - st.prop) * damp(10, dt);

    const k = dt > 0 ? damp(24, dt) : 1;
    slerpDir(st.u, st.u, u, k);
    slerpDir(st.f, st.f, f, k);
    slerpDir(st.h, st.h, h, k);

    // Directions are measured in stage space; solve in the chest frame.
    const lu = this.u.copy(st.u).applyQuaternion(this.qInv);
    const lf = this.f.copy(st.f).applyQuaternion(this.qInv);
    const lh = this.h.copy(st.h).applyQuaternion(this.qInv);
    const shoulder = out.shoulder.set(s * DIM.shoulderX, DIM.shoulderY, 0);
    const elbow = out.elbow.copy(shoulder).addScaledVector(lu, DIM.upperArm);
    const wrist = out.wrist.copy(elbow).addScaledVector(lf, DIM.forearm);
    if (st.prop > 1e-4) wrist.lerp(st.reach, st.prop);

    this.n.copy(lf); // forearm direction before solving, to carry the glove along
    this.solveArm(s, out, wrist, elbow);
    for (let i = 0; i < 2; i++) {
      const mid = this.m.addVectors(out.elbow, out.wrist).multiplyScalar(0.5);
      let push = pushDepth(out.wrist, 0.07);
      const midPush = pushDepth(mid, 0.06);
      push = Math.max(push, midPush * 1.15);
      this.c.copy(out.wrist).addScaledVector(lh, DIM.hand);
      push = Math.max(push, pushDepth(this.c, 0.07));
      const elbowPush = Math.max(pushDepth(out.elbow, 0.08), midPush * 0.6);
      if (push <= 1e-4 && elbowPush <= 1e-4) break;
      this.c.copy(out.wrist);
      this.c.z += Math.max(0, push);
      this.d.copy(out.elbow);
      this.d.z += Math.max(0, elbowPush);
      this.solveArm(s, out, this.c, this.d);
    }
    this.carryGlove(out, lh);
  }

  /** Rotates the glove direction with the solved forearm and places the glove centre. */
  private carryGlove(out: ArmPose, lh: Vector3): void {
    if (direction(this.d, out.elbow, out.wrist)) {
      this.qa.setFromUnitVectors(this.n, this.d);
      lh.applyQuaternion(this.qa);
      this.n.copy(this.d);
    }
    out.glove.copy(out.wrist).addScaledVector(lh, DIM.hand);
    const push = pushDepth(out.glove, 0.06);
    if (push > 0) {
      out.glove.z += push;
      direction(lh, out.wrist, out.glove);
      out.glove.copy(out.wrist).addScaledVector(lh, DIM.hand);
    }
    out.hand.p.copy(lh); // temporarily holds the glove direction (chest-local)
  }

  /** Two-bone IK with the current elbow as the pole; a no-op for an already consistent arm. */
  private solveArm(s: number, out: ArmPose, target: Vector3, pole: Vector3): void {
    const { upperArm: a, forearm: b } = DIM;
    const axis = this.m.subVectors(target, out.shoulder);
    let dist = axis.length();
    if (dist < 1e-5 || !Number.isFinite(dist)) { axis.set(0, -1, 0); dist = 1e-5; } else axis.divideScalar(dist);
    dist = clamp(dist, 0.13, a + b - 1e-5);
    const along = (a * a + dist * dist - b * b) / (2 * dist);
    const height = Math.sqrt(Math.max(0, a * a - along * along));
    const bend = this.d.copy(pole).sub(out.shoulder);
    bend.addScaledVector(axis, -bend.dot(axis));
    // Small bias so a straight arm still has a well-defined elbow side (out, down, back).
    this.shMid.set(s, -0.4, -0.4);
    this.shMid.addScaledVector(axis, -this.shMid.dot(axis));
    bend.addScaledVector(this.shMid, 0.012);
    if (bend.lengthSq() < 1e-10) bend.set(s, 0, 0).addScaledVector(axis, -axis.x * s);
    bend.normalize();
    const wx = axis.x * dist + out.shoulder.x;
    const wy = axis.y * dist + out.shoulder.y;
    const wz = axis.z * dist + out.shoulder.z;
    out.elbow.copy(out.shoulder).addScaledVector(axis, along).addScaledVector(bend, height);
    out.wrist.set(wx, wy, wz);
  }

  /**
   * Hands near the body (face, chest, hips) are mapped by proportion rather than by bone
   * direction, so that "touching your face" reaches the helmet despite different proportions.
   */
  private reachTarget(side: Side, frame: PlayerFrame, out: Vector3): number {
    const j = frame.joints;
    const S = j[JOINT[side].shoulder].pos, E = j[JOINT[side].elbow].pos, W = j[JOINT[side].wrist].pos;
    this.shMid.addVectors(j.shoulderL.pos, j.shoulderR.pos).multiplyScalar(0.5);
    const half = j.shoulderL.pos.distanceTo(j.shoulderR.pos) / 2;
    const bones = S.distanceTo(E) + E.distanceTo(W);
    if (!(half > 0.04) || !(bones > 0.1)) return 0;
    const hipW = smoothstep(0.3, 0.7, Math.min(this.conf(frame, 'hipL'), this.conf(frame, 'hipR')));
    this.hipMid.addVectors(j.hipL.pos, j.hipR.pos).multiplyScalar(0.5);
    const torso = lerp(half * 2.6, Math.max(half * 1.6, this.shMid.distanceTo(this.hipMid)), hipW);
    // Child torso frame.
    const x = this.c.subVectors(j.shoulderL.pos, j.shoulderR.pos).normalize();
    const up = this.d.subVectors(this.shMid, this.hipMid);
    if (hipW < 0.5 || up.lengthSq() < 1e-4) up.set(0, 1, 0);
    up.addScaledVector(x, -up.dot(x)).normalize();
    this.mat.makeBasis(x, up, this.m.crossVectors(x, up));
    this.qChild.setFromRotationMatrix(this.mat).invert();
    const rel = out.subVectors(W, this.shMid).applyQuaternion(this.qChild);
    const nx = Math.abs(rel.x) / half;
    const straight = W.distanceTo(S) / bones;
    const scaleZ = clamp((DIM.upperArm + DIM.forearm) / bones, 0.8, 1.8);
    out.set(
      (rel.x / half) * DIM.shoulderX,
      DIM.shoulderY + (rel.y / torso) * (DIM.shoulderY + DIM.waist),
      rel.z * scaleZ,
    );
    if (!Number.isFinite(out.x + out.y + out.z)) return 0;
    return (1 - smoothstep(1.1, 1.8, nx)) * (1 - smoothstep(0.78, 0.94, straight));
  }

  /** Keeps crossed gloves from passing through each other. */
  private separateHands(): void {
    const L = this.arms.L, R = this.arms.R;
    const d = L.glove.distanceTo(R.glove);
    const min = 0.15;
    if (!(d < min)) return;
    const k = 1 - d / min;
    // Left glove goes in front, right glove stays tucked behind.
    this.shiftArm(1, L, min * 0.85 * Math.sqrt(k));
  }

  private shiftArm(s: number, out: ArmPose, dz: number): void {
    this.qInv.copy(this.chest.q).invert();
    const lh = this.h.copy(out.hand.p);
    direction(this.n, out.elbow, out.wrist);
    this.c.copy(out.wrist);
    this.c.z += dz;
    this.d.copy(out.elbow);
    this.d.z += dz * 0.3;
    this.a.copy(this.d);
    this.solveArm(s, out, this.c, this.a);
    this.carryGlove(out, lh);
  }

  /** Converts a solved (chest-local) arm into segment transforms in suit space. */
  private finishArm(side: Side, dt: number): void {
    const out = this.arms[side];
    const st = this.armState[side];
    const q = this.chest.q;
    const lh = this.h.copy(out.hand.p);
    this.toSuit(out.shoulder);
    this.toSuit(out.elbow);
    this.toSuit(out.wrist);
    this.toSuit(out.glove);
    lh.applyQuaternion(q);
    const u = this.u, f = this.f;
    if (!direction(u, out.shoulder, out.elbow)) u.set(0, -1, 0);
    if (!direction(f, out.elbow, out.wrist)) f.copy(u);

    // Stable twist: carry the previous front axis along, steer it to the elbow bend plane.
    const front = st.front;
    front.addScaledVector(u, -front.dot(u));
    if (front.lengthSq() < 1e-6) front.crossVectors(u, X);
    front.normalize();
    const bend = this.a.copy(f).addScaledVector(u, -f.dot(u));
    const amount = bend.length();
    const wb = smoothstep(0.12, 0.45, amount);
    const k = dt > 0 ? damp(14, dt) : 1;
    if (wb > 0) this.turn(front, bend.divideScalar(amount), u, wb * k);
    const rest = this.b.copy(Z).applyQuaternion(q);
    rest.addScaledVector(u, -rest.dot(u));
    const rl = rest.length();
    if (rl > 0.2) this.turn(front, rest.divideScalar(rl), u, (1 - wb) * smoothstep(0.2, 0.7, rl) * damp(3, dt || 1));

    this.basis(out.upper.q, u, front);
    out.upper.p.copy(out.shoulder);
    const hinge = this.c.set(1, 0, 0).applyQuaternion(out.upper.q);
    this.basisX(out.fore.q, f, hinge);
    out.fore.p.copy(out.elbow);
    const hinge2 = this.c.set(1, 0, 0).applyQuaternion(out.fore.q);
    this.basisX(out.hand.q, lh, hinge2);
    out.hand.p.copy(out.wrist);
  }

  private toSuit(v: Vector3): void {
    v.applyQuaternion(this.chest.q).add(this.chest.p);
  }

  private turn(v: Vector3, to: Vector3, axis: Vector3, k: number): void {
    const angle = Math.atan2(this.m.crossVectors(v, to).dot(axis), v.dot(to));
    v.applyAxisAngle(axis, angle * clamp(k, 0, 1));
  }

  /** Segment frame: -y along dir, +z as close to `front` as possible. */
  private basis(q: Quaternion, dir: Vector3, front: Vector3): void {
    const y = this.a.copy(dir).negate();
    const z = this.b.copy(front).addScaledVector(y, -front.dot(y));
    if (z.lengthSq() < 1e-8) z.crossVectors(X, y);
    z.normalize();
    const x = this.m.crossVectors(y, z);
    q.setFromRotationMatrix(this.mat.makeBasis(x, y, z));
  }

  private basisX(q: Quaternion, dir: Vector3, side: Vector3): void {
    const y = this.a.copy(dir).negate();
    const x = this.b.copy(side).addScaledVector(y, -side.dot(y));
    if (x.lengthSq() < 1e-8) x.crossVectors(y, Z);
    x.normalize();
    const z = this.m.crossVectors(x, y);
    q.setFromRotationMatrix(this.mat.makeBasis(x, y, z));
  }

  private updateLegs(frame: PlayerFrame | null, dt: number): void {
    const t = this.time;
    const yaw = this.torso.yawP;
    const sway = 0.016 * Math.sin(t * 0.62) - this.torso.rollC * 0.08;
    const qYaw = this.qb.setFromAxisAngle(this.shMid.set(0, 1, 0), yaw);
    let lowest = Infinity;
    const k = dt > 0 ? damp(14, dt) : 1;
    for (const side of SIDES) {
      const s = side === 'L' ? 1 : -1;
      const st = this.legState[side];
      const out = this.legs[side];
      const iT = this.a.set(s * 0.07 - sway * 1.2, -1, 0.025 + (s * sway > 0 ? 0 : 0.03)).normalize().applyQuaternion(qYaw);
      const iS = this.b.set(s * 0.015 - sway * 1.2, -1, -0.025 - (s * sway > 0 ? 0 : 0.03)).normalize().applyQuaternion(qYaw);
      const tDir = this.u.copy(iT), sDir = this.f.copy(iS);
      let wk = 0, wa = 0;
      if (frame) {
        const j = frame.joints;
        wk = smoothstep(0.35, 0.65, this.conf(frame, JOINT[side].knee)) * this.presence;
        wa = wk * smoothstep(0.35, 0.65, this.conf(frame, JOINT[side].ankle));
        st.wk += (wk - st.wk) * damp(5, dt);
        st.wa += (wa - st.wa) * damp(5, dt);
        if (direction(this.c, j[JOINT[side].hip].pos, j[JOINT[side].knee].pos)) {
          this.c.z *= 0.8;
          this.c.y = Math.min(this.c.y, 0.3);
          slerpDir(tDir, iT, this.c.normalize(), st.wk);
        }
        if (direction(this.c, j[JOINT[side].knee].pos, j[JOINT[side].ankle].pos)) {
          this.c.z *= 0.8;
          this.c.y = Math.min(this.c.y, 0.2);
          slerpDir(sDir, iS, this.c.normalize(), st.wa);
        }
      } else {
        st.wk = st.wa = 0;
      }
      slerpDir(st.t, st.t, tDir, k);
      slerpDir(st.s, st.s, sDir, k);

      // Knees only bend one way: the shin may not swing forward of the thigh.
      const hipX = this.c.copy(X).applyQuaternion(this.pelvis.q);
      const pole = this.d.crossVectors(st.t, hipX);
      if (pole.lengthSq() < 1e-6) pole.copy(Z);
      pole.normalize();
      const sFix = this.n.copy(st.s);
      const fwd = sFix.dot(pole);
      if (fwd > 0) sFix.addScaledVector(pole, -fwd);
      if (sFix.lengthSq() < 1e-6) sFix.copy(st.t);
      // And cannot fold completely onto the thigh.
      sFix.normalize();
      if (sFix.dot(st.t) < -0.7) slerpDir(sFix, st.t, sFix, Math.acos(-0.7) / Math.max(1e-3, st.t.angleTo(sFix)));

      out.hip.set(s * DIM.hipX, 0, 0).applyQuaternion(this.pelvis.q);
      out.knee.copy(out.hip).addScaledVector(st.t, DIM.thigh);
      out.ankle.copy(out.knee).addScaledVector(sFix, DIM.shin);
      lowest = Math.min(lowest, out.ankle.y);
      this.basis(out.thigh.q, st.t, pole);
      const shinPole = this.d.crossVectors(sFix, hipX);
      if (shinPole.lengthSq() < 1e-6) shinPole.copy(Z);
      this.basis(out.shin.q, sFix, shinPole.normalize());
    }

    const lift = clamp(finite(frame?.lift ?? 0), 0, 1) * this.presence;
    this.lift += (lift - this.lift) * (dt > 0 ? damp(18, dt) : 1);
    const hipY = Math.max(0.42, DIM.ankleHeight - lowest) + this.lift;
    this.pelvis.p.set(sway, hipY, 0);
    this.placeChest();
    this.finishArm('L', dt);
    this.finishArm('R', dt);

    for (const side of SIDES) {
      const s = side === 'L' ? 1 : -1;
      const out = this.legs[side];
      const raised = smoothstep(0.02, 0.22, out.ankle.y - lowest);
      out.hip.add(this.pelvis.p);
      out.knee.add(this.pelvis.p);
      out.ankle.add(this.pelvis.p);
      out.thigh.p.copy(out.hip);
      out.shin.p.copy(out.knee);
      out.boot.p.copy(out.ankle);
      const shinPitch = clamp(Math.asin(clamp((out.knee.z - out.ankle.z) / DIM.shin, -1, 1)), -0.3, 1.1);
      out.boot.q.setFromEuler(this.euler.set(raised * shinPitch * 0.7, yaw + s * 0.13, 0, 'YXZ'));
    }
  }

  private updateHead(frame: PlayerFrame | null, dt: number): void {
    let yaw = 0, pitch = 0, roll = 0;
    if (frame?.present) {
      const q = frame.face.rotation;
      if (Number.isFinite(q.x + q.y + q.z + q.w) && q.lengthSq() > 0.5) {
        this.euler.setFromQuaternion(this.qa.copy(q).normalize(), 'YXZ');
        yaw = clamp(this.euler.y, -1.0, 1.0);
        pitch = clamp(this.euler.x, -0.7, 0.7);
        roll = clamp(this.euler.z, -0.6, 0.6);
      }
    }
    const k = damp(16, dt);
    const h = this.head;
    h.yaw += (yaw - h.yaw) * k;
    h.pitch += (pitch - h.pitch) * k;
    h.roll += (roll - h.roll) * k;
    this.qa.setFromEuler(this.euler.set(h.pitch, h.yaw, h.roll, 'YXZ'));
    this.helmet.q.copy(this.chest.q).slerp(this.qa, 0.25 * this.presence);
    const { yawC, pitch: chestPitch } = this.torso;
    this.qa.setFromEuler(this.euler.set(
      lerp(chestPitch, h.pitch, 0.35),
      lerp(yawC, h.yaw, 0.35),
      h.roll * this.presence,
      'YXZ',
    ));
    this.face.copy(this.helmet.q).invert().multiply(this.qa);
    if (!Number.isFinite(this.face.x + this.face.w)) this.face.copy(IDENTITY);
  }
}
