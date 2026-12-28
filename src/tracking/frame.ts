import { Quaternion, Vector3 } from 'three';
import { JOINT_NAMES, type Joint, type JointName, type PlayerFrame } from '../types';

export const FACE_SIZE = 512;

export function createPlayerFrame(): PlayerFrame {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FACE_SIZE;
  const joints = {} as Record<JointName, Joint>;
  for (const name of JOINT_NAMES) joints[name] = { pos: new Vector3(), confidence: 0 };
  return {
    present: false,
    joints,
    screenX: 0,
    lift: 0,
    face: { canvas, version: 0, valid: false, rotation: new Quaternion() },
  };
}
