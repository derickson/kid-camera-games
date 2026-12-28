/** Lenient, pure pose judging from PlayerFrame joints. Everything scales with the child's size. */
import type { Joint, JointName } from '../types';

export type PoseId = 'reach' | 'star' | 'hero' | 'wave';
export const POSES: readonly PoseId[] = ['reach', 'star', 'hero', 'wave'];

export const POSE_TEXT: Record<PoseId, [en: string, es: string]> = {
  reach: ['Reach for the stars!', '¡Alcanza las estrellas!'],
  star: ['Make a star shape!', '¡Haz una estrella!'],
  hero: ['Superhero!', '¡Superhéroe!'],
  wave: ['Astronaut wave!', '¡Saludo de astronauta!'],
};

export type Joints = Record<JointName, Joint>;

const MIN_CONFIDENCE = 0.35;

export function legsVisible(j: Joints): boolean {
  return j.ankleL.confidence >= 0.5 && j.ankleR.confidence >= 0.5;
}

interface Arm {
  /** Wrist height above the shoulder, in torso lengths. */
  up: number;
  /** Wrist distance outward from the shoulder, in torso lengths. */
  out: number;
  /** Wrist height above the elbow, in torso lengths. */
  forearm: number;
  seen: boolean;
}

const armL: Arm = { up: 0, out: 0, forearm: 0, seen: false };
const armR: Arm = { up: 0, out: 0, forearm: 0, seen: false };

function measure(arm: Arm, shoulder: Joint, elbow: Joint, wrist: Joint, outward: number, torso: number): Arm {
  arm.up = (wrist.pos.y - shoulder.pos.y) / torso;
  arm.out = ((wrist.pos.x - shoulder.pos.x) * outward) / torso;
  arm.forearm = (wrist.pos.y - elbow.pos.y) / torso;
  arm.seen = wrist.confidence >= MIN_CONFIDENCE && shoulder.confidence >= MIN_CONFIDENCE;
  return arm;
}

const spread = (a: Arm) => a.seen && a.out > 0.5 && a.up > -0.4 && a.up < 1.4;
/** "a" raised high while "b" stays low. */
const oneUp = (a: Arm, b: Arm) => a.seen && a.up > 0.45 && b.up < 0;
/** Forearm raised with the hand around head height; the other arm does anything. */
const waving = (a: Arm) => a.seen && a.up > -0.15 && a.forearm > 0.25;

export function judgePose(id: PoseId, j: Joints): boolean {
  // Joints are relative to the hip midpoint, so shoulder height is the torso length.
  const torso = Math.max(0.22, (j.shoulderL.pos.y + j.shoulderR.pos.y) / 2);
  // Suit "L" is on screen right (+x).
  const l = measure(armL, j.shoulderL, j.elbowL, j.wristL, 1, torso);
  const r = measure(armR, j.shoulderR, j.elbowR, j.wristR, -1, torso);

  switch (id) {
    case 'reach':
      return l.seen && r.seen && l.up > 0.3 && r.up > 0.3;
    case 'star': {
      if (!spread(l) || !spread(r)) return false;
      if (!legsVisible(j)) return true;
      const feet = j.ankleL.pos.x - j.ankleR.pos.x;
      const hips = Math.max(0.1, j.hipL.pos.x - j.hipR.pos.x);
      return feet > hips * 1.5;
    }
    case 'hero':
      return oneUp(l, r) || oneUp(r, l);
    case 'wave':
      return waving(l) || waving(r);
  }
}
