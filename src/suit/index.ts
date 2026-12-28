import { Group, Vector3 } from 'three';
import type { AstronautSuit, PlayerFrame, Side } from '../types';
import { backpack, boot, chest, forearm, glove, pelvis, shin, thigh, upperArm } from './parts';
import { Helmet } from './helmet';
import { createMaterials } from './materials';
import { Rig, clamp, type Pose } from './rig';

interface Piece {
  /** Follows the rig. */
  mount: Group;
  /** Offset used only while suiting up; identity when assembled. */
  fly: Group;
  pose: Pose;
  start: number;
  end: number;
  from: Vector3;
  spin: number;
}

const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

export function createSuit(): AstronautSuit {
  const materials = createMaterials();
  const rig = new Rig();
  const helmet = new Helmet(materials);
  const root = new Group();
  root.name = 'suit';
  const pieces: Piece[] = [];
  const add = (
    name: string, mesh: Group, pose: Pose, start: number, end: number,
    x: number, y: number, z: number, spin = 0,
  ) => {
    const mount = new Group();
    mount.name = name;
    const fly = new Group();
    fly.add(mesh);
    mount.add(fly);
    root.add(mount);
    pieces.push({ mount, fly, pose, start, end, from: new Vector3(x, y, z), spin });
  };

  for (const side of ['L', 'R'] as Side[]) {
    const s = side === 'L' ? 1 : -1;
    const leg = rig.legs[side], arm = rig.arms[side];
    add(`boot${side}`, boot(materials), leg.boot, 0.0, 0.17, s * 1.1, 0.15, 0.5, s * 3);
    add(`shin${side}`, shin(materials), leg.shin, 0.11, 0.27, s * 1.0, 0.1, 0.4, s * 2);
    add(`thigh${side}`, thigh(materials), leg.thigh, 0.19, 0.36, s * 1.0, 0.2, 0.4, s * -2);
    add(`upperArm${side}`, upperArm(materials, side), arm.upper, 0.55, 0.7, s * 1.1, 0.35, 0.3, s * 2);
    add(`forearm${side}`, forearm(materials), arm.fore, 0.6, 0.76, s * 1.1, 0.1, 0.5, s * -2);
    add(`hand${side}`, glove(materials, side), arm.hand, 0.71, 0.86, s * 0.8, 0.1, 0.9, s * 4);
  }
  add('pelvis', pelvis(materials), rig.pelvis, 0.29, 0.45, 0, 0.1, 1.2, 3);
  add('chest', chest(materials), rig.chest, 0.37, 0.55, 0, 0.9, 0.7, -1.5);
  add('backpack', backpack(materials), rig.chest, 0.46, 0.63, 0, 0.45, -1.6, 2);
  add('helmet', helmet.group, rig.helmet, 0.82, 1.0, 0, 1.0, 0.25, 3);

  let assembly = 1;

  const applyPose = () => {
    for (const p of pieces) {
      p.mount.position.copy(p.pose.p);
      p.mount.quaternion.copy(p.pose.q);
    }
    helmet.head.quaternion.copy(rig.face);
  };

  const applyAssembly = () => {
    for (const p of pieces) {
      const t = clamp((assembly - p.start) / (p.end - p.start), 0, 1);
      p.mount.visible = t > 0;
      const rest = t >= 1 ? 0 : 1 - easeOutBack(t);
      p.fly.position.copy(p.from).multiplyScalar(rest);
      p.fly.rotation.set(0, p.spin * Math.max(0, rest), 0);
      p.fly.scale.setScalar(t >= 1 ? 1 : 0.35 + 0.65 * t);
    }
  };

  applyPose();
  applyAssembly();
  helmet.update(null, 0);

  return {
    root,
    update(frame: PlayerFrame, dt: number) {
      rig.update(frame, dt);
      applyPose();
      helmet.update(frame.face, clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1));
    },
    getHand(side: Side, out: Vector3): Vector3 {
      root.updateWorldMatrix(true, false);
      return out.copy(rig.arms[side].glove).applyMatrix4(root.matrixWorld);
    },
    setAssembly(t: number) {
      const next = clamp(Number.isFinite(t) ? t : 1, 0, 1);
      if (next === assembly) return;
      assembly = next;
      applyAssembly();
    },
    setAccent(color: number) {
      materials.setAccent(color);
    },
    dispose() {
      root.traverse((o) => {
        const mesh = o as import('three').Mesh;
        mesh.geometry?.dispose();
      });
      helmet.dispose();
      materials.dispose();
      root.removeFromParent();
    },
  };
}
