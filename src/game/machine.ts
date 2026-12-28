/** Pure phase machine: no DOM, no three.js. */
import type { GamePhase } from '../types';

export const SUITUP_S = 4;
export const CELEBRATE_S = 4;
export const ABSENT_RESET_S = 3;
export const GOAL = 8;
export const POSE_AT = 4;
export const POSE_HOLD_S = 1;
export const POSE_TIMEOUT_S = 12;

export const EV = {
  ATTRACT: 1,
  SUITUP: 2,
  PLAY: 4,
  CELEBRATE: 8,
  /** Move on to the next world (emitted together with PLAY). */
  ADVANCE: 16,
  POSE_START: 32,
  POSE_DONE: 64,
  POSE_SKIP: 128,
} as const;

export interface Machine {
  phase: GamePhase;
  /** Seconds of presence spent in the current phase. */
  time: number;
  /** Seconds since the player was last seen. */
  absent: number;
  score: number;
  pose: 'waiting' | 'active' | 'finished';
  poseTime: number;
  /** Seconds the pose has been held. */
  hold: number;
}

export function createMachine(): Machine {
  return { phase: 'attract', time: 0, absent: 0, score: 0, pose: 'waiting', poseTime: 0, hold: 0 };
}

export function resetRound(m: Machine): void {
  m.score = 0;
  m.pose = 'waiting';
  m.poseTime = 0;
  m.hold = 0;
}

function enter(m: Machine, phase: GamePhase): void {
  m.phase = phase;
  m.time = 0;
}

/** Advances the machine in place and returns a bitmask of EV flags. */
export function stepMachine(m: Machine, dt: number, present: boolean, collected: number, poseMatched: boolean): number {
  if (m.phase === 'attract') {
    m.time += dt;
    if (!present) return 0;
    m.absent = 0;
    resetRound(m);
    enter(m, 'suitup');
    return EV.SUITUP;
  }
  if (!present) {
    // Brief dropouts freeze everything; a long one hands the exhibit to the next child.
    m.absent += dt;
    if (m.absent <= ABSENT_RESET_S) return 0;
    m.absent = 0;
    resetRound(m);
    enter(m, 'attract');
    return EV.ATTRACT;
  }
  m.absent = 0;
  m.time += dt;

  if (m.phase === 'suitup') {
    if (m.time < SUITUP_S) return 0;
    enter(m, 'play');
    return EV.PLAY;
  }

  if (m.phase === 'celebrate') {
    if (m.time < CELEBRATE_S) return 0;
    resetRound(m);
    enter(m, 'play');
    return EV.PLAY | EV.ADVANCE;
  }

  if (m.pose === 'active') {
    m.poseTime += dt;
    // Losing the pose drains the ring slowly rather than emptying it.
    m.hold = poseMatched ? m.hold + dt : Math.max(0, m.hold - dt * 0.5);
    if (m.hold >= POSE_HOLD_S) {
      m.pose = 'finished';
      return EV.POSE_DONE;
    }
    if (m.poseTime >= POSE_TIMEOUT_S) {
      m.pose = 'finished';
      return EV.POSE_SKIP;
    }
    return 0;
  }

  m.score = Math.min(GOAL, m.score + collected);
  if (m.score >= GOAL) {
    enter(m, 'celebrate');
    return EV.CELEBRATE;
  }
  if (m.pose === 'waiting' && m.score >= POSE_AT) {
    m.pose = 'active';
    m.poseTime = 0;
    m.hold = 0;
    return EV.POSE_START;
  }
  return 0;
}
