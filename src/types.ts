/**
 * Shared contracts between tracking, suit, world, game and ui. Owned by the integrator.
 *
 * STAGE SPACE (three.js, metres): +x = screen right, +y = up, +z = toward the viewer.
 * The floor is y = 0. The suit faces +z.
 *
 * MIRRORING: this is a mirror. Everything in PlayerFrame is ALREADY mirrored by tracking;
 * nobody downstream flips anything. Sides are named by the SUIT's own anatomy: since the
 * suit faces the viewer, suit "L" is on SCREEN RIGHT (+x) and is driven by the child's
 * RIGHT limb.
 */
import type { Quaternion, Vector3 } from 'three';

export type Side = 'L' | 'R';
export const JOINT_NAMES = [
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR', 'head',
] as const;
export type JointName = (typeof JOINT_NAMES)[number];

export interface Joint {
  /** Relative to the hip midpoint, stage axes, metres (child's real-ish size, NOT suit size). */
  pos: Vector3;
  /** 0..1. Below ~0.5 the joint is a guess (e.g. legs out of frame). */
  confidence: number;
}

export interface PlayerFrame {
  /** True while a person is being tracked (tracking handles brief dropouts/hysteresis). */
  present: boolean;
  joints: Record<JointName, Joint>;
  /** Mirrored horizontal hip position in the camera view: -1 screen left .. +1 screen right. */
  screenX: number;
  /**
   * Smoothed height of the body above its own standing baseline, in metres (jump > 0, crouch < 0).
   * 0 when unknown (e.g. feet out of frame).
   */
  lift: number;
  face: FaceFrame;
}

export interface FaceFrame {
  /** Square canvas: mirrored, roll-corrected face crop with a feathered oval alpha mask. */
  canvas: HTMLCanvasElement;
  /** Increments whenever the canvas pixels changed; upload the texture only then. */
  version: number;
  /** False until a face has been captured for the current player. */
  valid: boolean;
  /** Head orientation in stage axes; identity = looking straight at the viewer. */
  rotation: Quaternion;
}

export interface PlayerSource {
  /** Resolves when camera and models are ready. Rejects with a readable Error. */
  start(): Promise<void>;
  /** Called once per render frame. Returns the same (mutated) object each time. */
  update(nowMs: number): PlayerFrame;
  dispose(): void;
}

/** Implemented by src/suit. Feet stand on y = 0, total height ~1.9 m at scale 1. */
export interface AstronautSuit {
  readonly root: import('three').Group;
  /** Retargets the player onto the suit. dt in seconds. */
  update(frame: PlayerFrame, dt: number): void;
  /** World-space centre of a glove, for collisions. Writes into and returns `out`. */
  getHand(side: Side, out: Vector3): Vector3;
  /** 0 = nothing worn, 1 = fully suited: pieces fly in and lock on, for the suit-up sequence. */
  setAssembly(t: number): void;
  /** Accent colour for stripes/lights. */
  setAccent(color: number): void;
  dispose(): void;
}

export type WorldId = 'mars' | 'moon' | 'orbit';

export interface WorldInfo {
  id: WorldId;
  nameEn: string;
  nameEs: string;
  accent: number;
  /** m/s^2 for floating debris etc. */
  gravity: number;
}

/** Implemented by src/world. Owns background, ground, lights, fog. */
export interface WorldStage {
  readonly root: import('three').Group;
  readonly current: WorldInfo;
  /** Cross-fades/transitions to another world. */
  setWorld(id: WorldId, immediate?: boolean): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export type GamePhase = 'attract' | 'suitup' | 'play' | 'celebrate';

/** Implemented by src/game. Owns collectibles, scoring, pose challenges, phase machine. */
export interface GameContext {
  scene: import('three').Scene;
  camera: import('three').PerspectiveCamera;
  suit: AstronautSuit;
  world: WorldStage;
  hud: Hud;
  sound: Sound;
}
export interface Game {
  readonly phase: GamePhase;
  update(frame: PlayerFrame, dt: number, elapsed: number): void;
  /** Staff/dev control: jump to the next world. */
  nextWorld(): void;
  dispose(): void;
}

/** Implemented by src/ui (DOM overlay, English + Spanish). */
export interface Hud {
  setPhase(phase: GamePhase): void;
  setWorld(info: WorldInfo): void;
  setScore(collected: number, goal: number): void;
  /** Big centred bilingual message; empty/undefined clears it. */
  setPrompt(en?: string, es?: string): void;
  /** Ring around the suit icon, 0..1 (suit-up progress, pose hold progress). */
  setRing(progress: number): void;
  /** Loading / camera error screen. Undefined hides it. */
  setStatus(message?: string, isError?: boolean): void;
}

/** Implemented by src/ui. Synthesised WebAudio; silent until unlocked by a user gesture. */
export interface Sound {
  unlock(): void;
  play(name: 'collect' | 'lock' | 'success' | 'whoosh' | 'step'): void;
  setMuted(muted: boolean): void;
}
