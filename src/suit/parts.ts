/**
 * The rigid body segments. Limb segments hang along -y from their joint with +z as their front;
 * chest and backpack use chest-local space; pelvis uses the hip midpoint.
 */
import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Side } from '../types';
import { DIM } from './dims';
import { Builder, band, bellows, loft, place } from './geometry';
import type { Materials } from './materials';

const box = (w: number, h: number, d: number, r: number): BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 3, r);
const cyl = (r: number, h: number, seg = 20, r2 = r): BufferGeometry => new CylinderGeometry(r, r2, h, seg);
const ball = (r: number, w = 22, h = 16): BufferGeometry => new SphereGeometry(r, w, h);
const tube = (points: [number, number, number][], radius: number): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 24, radius, 6, false);

export function upperArm(m: Materials, side: Side): Group {
  const s = side === 'L' ? 1 : -1;
  const g = new Group();
  const b = new Builder();
  // Shoulder dome and bearing ring.
  b.add(m.fabric, ball(0.108));
  b.add(m.shell, place(new TorusGeometry(0.093, 0.022, 10, 32), s * 0.006, -0.055, 0, Math.PI / 2, 0, 0));
  b.add(m.dark, band(0.095, 0.095, 0.006, -0.08));
  b.add(m.fabric, loft([
    { y: -0.05, rx: 0.092, rz: 0.094 }, { y: -0.09, rx: 0.096, rz: 0.098 },
    { y: -0.14, rx: 0.092, rz: 0.094 }, { y: -0.19, rx: 0.086, rz: 0.088 },
    { y: -0.24, rx: 0.079, rz: 0.081 },
  ], 28, 0.025));
  b.add(m.accent, loft([
    { y: -0.135, rx: 0.0965, rz: 0.0985 }, { y: -0.17, rx: 0.0915, rz: 0.0935 },
  ], 28));
  b.add(m.fabric, loft(bellows(-0.23, -DIM.upperArm, 0.079, 0.012, 2), 28, 0.012));
  b.add(m.soft, place(ball(0.071), 0, -DIM.upperArm, 0));
  b.build(g);
  return g;
}

export function forearm(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  b.add(m.fabric, loft(bellows(0.012, -0.055, 0.079, 0.012, 2), 28, 0.012));
  b.add(m.fabric, loft([
    { y: -0.05, rx: 0.08, rz: 0.08 }, { y: -0.11, rx: 0.087, rz: 0.089 },
    { y: -0.16, rx: 0.082, rz: 0.084 }, { y: -0.21, rx: 0.07, rz: 0.072 },
    { y: -0.235, rx: 0.064, rz: 0.066 },
  ], 28, 0.022));
  b.add(m.grey, loft([{ y: -0.215, rx: 0.0715, rz: 0.0735 }, { y: -0.232, rx: 0.067, rz: 0.069 }], 28));
  // Wrist ring.
  b.add(m.metal, loft([
    { y: -0.232, rx: 0.07, rz: 0.07 }, { y: -0.24, rx: 0.074, rz: 0.074 },
    { y: -0.262, rx: 0.074, rz: 0.074 }, { y: -0.27, rx: 0.066, rz: 0.066 },
  ], 28));
  b.add(m.accent, band(0.0745, 0.0745, 0.0045, -0.251));
  b.build(g);
  return g;
}

/** Glove: palm faces the body (-s x), thumb forward. */
export function glove(m: Materials, side: Side): Group {
  const s = side === 'L' ? 1 : -1;
  const g = new Group();
  const b = new Builder();
  b.add(m.dark, place(cyl(0.056, 0.03), 0, -0.008, 0));
  b.add(m.soft, loft([
    { y: -0.012, rx: 0.047, rz: 0.058 }, { y: -0.045, rx: 0.042, rz: 0.066, e: 2.6 },
    { y: -0.09, rx: 0.038, rz: 0.064, e: 2.8 }, { y: -0.11, rx: 0.028, rz: 0.055, e: 2.8 },
  ], 24, 0.02, true, true));
  // Fingers, curling gently toward the palm.
  const fingers = [-0.043, -0.0145, 0.0145, 0.043];
  fingers.forEach((z, i) => {
    const len = [0.035, 0.05, 0.052, 0.044][i];
    b.add(m.soft, place(new CapsuleGeometry(0.0165, len, 4, 10), -s * 0.004, -0.116, z, 0, 0, -s * 0.18));
    b.add(m.grey, place(ball(0.0178, 10, 8), -s * (0.004 + len * 0.11), -0.117 - len * 0.54, z));
  });
  b.add(m.soft, place(new CapsuleGeometry(0.02, 0.045, 4, 10), -s * 0.018, -0.06, 0.072, -0.55, 0, -s * 0.2));
  b.add(m.grey, place(ball(0.0212, 10, 8), -s * 0.023, -0.087, 0.088));
  // Back-of-hand guard.
  b.add(m.shell, place(box(0.018, 0.05, 0.085, 0.008), s * 0.037, -0.06, 0));
  b.build(g);
  for (const mesh of g.children) (mesh as Mesh).geometry.scale(1.2, 1.12, 1.2);
  return g;
}

export function thigh(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  b.add(m.fabric, ball(0.11));
  b.add(m.shell, place(new TorusGeometry(0.097, 0.02, 10, 32), 0, -0.07, 0, Math.PI / 2, 0, 0));
  b.add(m.fabric, loft([
    { y: -0.03, rx: 0.102, rz: 0.108 }, { y: -0.1, rx: 0.11, rz: 0.116 },
    { y: -0.18, rx: 0.106, rz: 0.11 }, { y: -0.27, rx: 0.093, rz: 0.096 },
    { y: -0.305, rx: 0.088, rz: 0.091 },
  ], 30, 0.025));
  b.add(m.accent, loft([{ y: -0.21, rx: 0.104, rz: 0.108 }, { y: -0.25, rx: 0.098, rz: 0.1015 }], 30));
  b.add(m.fabric, loft(bellows(-0.3, -DIM.thigh, 0.09, 0.012, 2), 30, 0.012));
  b.add(m.soft, place(ball(0.082), 0, -DIM.thigh, 0));
  // Utility pocket.
  b.add(m.fabric, place(box(0.11, 0.11, 0.035, 0.014), 0, -0.135, 0.103));
  b.add(m.grey, place(box(0.114, 0.02, 0.04, 0.008), 0, -0.088, 0.104));
  b.build(g);
  return g;
}

export function shin(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  b.add(m.fabric, loft(bellows(0.015, -0.07, 0.089, 0.012, 2), 30, 0.012));
  b.add(m.fabric, loft([
    { y: -0.065, rx: 0.09, rz: 0.092 }, { y: -0.14, rx: 0.093, rz: 0.097, z: -0.004 },
    { y: -0.22, rx: 0.086, rz: 0.09 }, { y: -0.295, rx: 0.08, rz: 0.083 },
  ], 30, 0.025));
  b.add(m.shell, place(box(0.1, 0.09, 0.04, 0.018), 0, -0.02, 0.078)); // knee guard
  b.add(m.fabric, loft(bellows(-0.29, -0.375, 0.082, 0.012, 3), 30, 0.012));
  b.add(m.metal, band(0.086, 0.09, 0.012, -DIM.shin + 0.02));
  b.add(m.soft, place(ball(0.074), 0, -DIM.shin, 0));
  b.build(g);
  return g;
}

/** Origin at the ankle; the sole is DIM.ankleHeight below. */
export function boot(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  const floor = -DIM.ankleHeight;
  b.add(m.shell, loft([
    { y: 0.03, rx: 0.086, rz: 0.09 }, { y: -0.03, rx: 0.092, rz: 0.098, z: 0.004 },
    { y: -0.065, rx: 0.098, rz: 0.125, z: 0.028, e: 2.4 },
    { y: -0.095, rx: 0.104, rz: 0.152, z: 0.052, e: 2.8 },
    { y: floor + 0.022, rx: 0.102, rz: 0.156, z: 0.055, e: 3 },
  ], 32, 0.008, true));
  b.add(m.dark, loft([
    { y: floor + 0.042, rx: 0.109, rz: 0.163, z: 0.056, e: 3 },
    { y: floor + 0.012, rx: 0.112, rz: 0.167, z: 0.056, e: 3 },
    { y: floor, rx: 0.103, rz: 0.158, z: 0.056, e: 3 },
  ], 32, 0, true, true));
  b.add(m.grey, place(box(0.12, 0.05, 0.07, 0.022), 0, floor + 0.06, 0.168));
  b.add(m.accent, band(0.094, 0.103, 0.007, -0.028, 0.004));
  b.add(m.grey, place(box(0.19, 0.026, 0.03, 0.01), 0, -0.052, 0.102, 0.5, 0, 0));
  b.build(g);
  return g;
}

export function pelvis(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  // Soft waist, rippled up into the torso.
  b.add(m.fabric, loft([
    { y: 0.215, rx: 0.19, rz: 0.15 }, { y: 0.19, rx: 0.2, rz: 0.16 }, { y: 0.165, rx: 0.186, rz: 0.148 },
    { y: 0.14, rx: 0.199, rz: 0.159 }, { y: 0.115, rx: 0.186, rz: 0.148 }, { y: 0.09, rx: 0.202, rz: 0.161 },
  ], 36, 0.015));
  b.add(m.soft, loft([
    { y: 0.095, rx: 0.212, rz: 0.166, e: 2.3 }, { y: 0.03, rx: 0.224, rz: 0.17, e: 2.3 },
    { y: -0.035, rx: 0.205, rz: 0.158 }, { y: -0.085, rx: 0.14, rz: 0.125 },
    { y: -0.105, rx: 0.05, rz: 0.07 },
  ], 36, 0.012, false, true));
  b.add(m.grey, band(0.216, 0.17, 0.014, 0.085));
  b.add(m.metal, place(box(0.08, 0.035, 0.025, 0.008), 0, 0.085, 0.178));
  // The V of restraint seams from the hips to the crotch.
  for (const s of [1, -1]) {
    b.add(m.grey, tube([
      [s * 0.2, 0.078, 0.085], [s * 0.135, 0.03, 0.146], [s * 0.065, -0.035, 0.151], [0, -0.092, 0.118],
    ], 0.011));
    b.add(m.dark, tube([
      [s * 0.2, 0.078, -0.085], [s * 0.135, 0.03, -0.146], [0, -0.092, -0.118],
    ], 0.008));
    b.add(m.metal, place(cyl(0.022, 0.02, 14), s * 0.175, 0.052, 0.12, Math.PI / 2, s * 0.6, 0));
  }
  b.build(g);
  return g;
}

export function chest(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  // Soft filler under the torso, hidden until the chest leans against the hips.
  b.add(m.fabric, loft([
    { y: 0.13, rx: 0.19, rz: 0.15 }, { y: 0.06, rx: 0.188, rz: 0.148 }, { y: -0.04, rx: 0.16, rz: 0.125 },
  ], 32));
  // Hard upper torso.
  b.add(m.shell, loft([
    { y: 0.465, rx: 0.11, rz: 0.11 },
    { y: 0.452, rx: 0.19, rz: 0.14, e: 2.3 },
    { y: 0.42, rx: 0.247, rz: 0.17, e: 2.6 },
    { y: 0.355, rx: 0.264, rz: 0.19, z: 0.004, e: 2.8 },
    { y: 0.25, rx: 0.254, rz: 0.2, z: 0.01, e: 3 },
    { y: 0.14, rx: 0.232, rz: 0.19, z: 0.01, e: 2.8 },
    { y: 0.1, rx: 0.228, rz: 0.185, z: 0.008, e: 2.6 },
  ], 44, 0, true, true));
  // Pronounced hem ring.
  b.add(m.shell, band(0.232, 0.19, 0.022, 0.108, 0.008, 48));
  b.add(m.dark, band(0.228, 0.186, 0.009, 0.082, 0.008, 48));
  // Shoulder sockets.
  for (const s of [1, -1]) {
    b.add(m.shell, place(new TorusGeometry(0.103, 0.022, 10, 32), s * 0.232, 0.375, 0, 0, Math.PI / 2, 0));
    b.add(m.dark, place(new TorusGeometry(0.103, 0.008, 8, 32), s * 0.256, 0.375, 0, 0, Math.PI / 2, 0));
    // Harness straps running to the chest panel.
    b.add(m.grey, tube([
      [s * 0.17, 0.44, 0.12], [s * 0.183, 0.37, 0.188], [s * 0.16, 0.28, 0.212], [s * 0.1, 0.23, 0.215],
    ], 0.013));
    b.add(m.metal, place(cyl(0.02, 0.016, 14), s * 0.19, 0.175, 0.19, Math.PI / 2, s * 0.35, 0));
  }
  // Chest control panel.
  b.add(m.grey, place(box(0.22, 0.12, 0.055, 0.018), 0, 0.235, 0.205));
  b.add(m.dark, place(box(0.095, 0.046, 0.012, 0.005), -0.042, 0.255, 0.234));
  b.add(m.lamp, place(box(0.07, 0.006, 0.004, 0.002), -0.042, 0.262, 0.242));
  b.add(m.accent, place(cyl(0.017, 0.018), 0.05, 0.255, 0.238, Math.PI / 2, 0, 0));
  b.add(m.metal, place(cyl(0.013, 0.02), 0.088, 0.255, 0.236, Math.PI / 2, 0, 0));
  for (let i = 0; i < 4; i++) {
    b.add(m.metal, place(box(0.022, 0.014, 0.014, 0.004), -0.075 + i * 0.034, 0.205, 0.234));
  }
  b.add(m.accent, place(box(0.03, 0.014, 0.014, 0.004), 0.072, 0.205, 0.234));
  // Mission patch.
  b.add(m.accent, place(cyl(0.036, 0.01, 24), 0.125, 0.345, 0.194, Math.PI / 2, 0.42, 0));
  b.add(m.shell, place(new TorusGeometry(0.036, 0.005, 8, 24), 0.127, 0.345, 0.198, 0, 0.42, 0));
  // Neck ring the helmet seats on.
  const neck = DIM.helmetY - 0.2;
  b.add(m.dark, band(0.17, 0.164, 0.022, neck, DIM.helmetZ + 0.005, 44));
  b.add(m.metal, band(0.18, 0.174, 0.01, neck - 0.018, DIM.helmetZ + 0.005, 44));
  // Collar under the helmet.
  b.add(m.fabric, loft([
    { y: 0.468, rx: 0.175, rz: 0.165 }, { y: 0.45, rx: 0.196, rz: 0.184 }, { y: 0.43, rx: 0.18, rz: 0.17 },
  ], 36));
  b.build(g);
  return g;
}

/** The life support box, in chest-local space. */
export function backpack(m: Materials): Group {
  const g = new Group();
  const b = new Builder();
  b.add(m.shell, place(box(0.64, 0.67, 0.22, 0.07), 0, 0.42, -0.275));
  // Raised top module, the part that shows above the shoulders.
  b.add(m.shell, place(box(0.56, 0.12, 0.19, 0.045), 0, 0.77, -0.28));
  for (const s of [1, -1]) {
    b.add(m.grey, place(cyl(0.04, 0.018, 24), s * 0.235, 0.68, -0.158, Math.PI / 2, 0, 0));
    b.add(m.metal, place(new TorusGeometry(0.03, 0.006, 8, 24), s * 0.235, 0.68, -0.147));
    b.add(m.dark, place(box(0.012, 0.19, 0.03, 0.005), s * 0.322, 0.5, -0.22));
    b.add(m.dark, place(box(0.085, 0.022, 0.012, 0.005), s * 0.19, 0.778, -0.182));
    b.add(m.metal, place(cyl(0.03, 0.05, 16), s * 0.25, 0.1, -0.3));
  }
  b.add(m.accent, place(box(0.075, 0.03, 0.014, 0.006), -0.245, 0.8, -0.182));
  b.add(m.lamp, place(ball(0.012, 10, 8), 0.25, 0.805, -0.182));
  b.add(m.metal, place(cyl(0.007, 0.09, 8), -0.245, 0.86, -0.3));
  b.add(m.accent, place(ball(0.017, 10, 8), -0.245, 0.908, -0.3));
  // Back face.
  b.add(m.grey, place(box(0.34, 0.28, 0.02, 0.008), 0, 0.5, -0.39));
  for (let i = 0; i < 4; i++) b.add(m.dark, place(new BoxGeometry(0.24, 0.012, 0.01), 0, 0.44 + i * 0.038, -0.402));
  b.build(g);
  return g;
}
