import * as THREE from 'three';
import type { Game, GameContext, PlayerFrame, WorldId } from '../types';
import { nextWorldId } from '../world/info';
import { createItems, createKinds, type Item } from './collectibles';
import { createEffects } from './effects';
import {
  createMachine, EV, GOAL, POSE_HOLD_S, resetRound, stepMachine, SUITUP_S,
} from './machine';
import { createPictogram, type CardId } from './pictogram';
import { judgePose, legsVisible, POSE_TEXT, POSES, type PoseId } from './poses';
import { isTouching, spawnPosition, visibleBounds, type Bounds, type Point } from './spawn';

const MAX_ITEMS = 3;
const DRIFT_AFTER_S = 8;
const DRIFT_SPEED = 0.22;
/** How often the empty exhibit moves to the next world. */
const ATTRACT_CYCLE_S = 16;
const LOCKS = [0.18, 0.36, 0.54, 0.72, 0.9];

export function createGame(ctx: GameContext): Game {
  const { scene, camera, suit, world, hud, sound } = ctx;
  const root = new THREE.Group();
  root.name = 'game';
  scene.add(root);

  const kinds = createKinds();
  const items = createItems(MAX_ITEMS);
  const effects = createEffects();
  const pictogram = createPictogram();
  root.add(effects.group, pictogram.mesh, ...items.map((i) => i.group));

  const m = createMachine();
  const hands = [new THREE.Vector3(), new THREE.Vector3()];
  const bounds: Bounds = { halfW: 2, minY: 0.6, maxY: 2.2 };
  const spot: Point = { x: 0, y: 0 };
  const forward = new THREE.Vector3();

  let spawnWait = 0;
  let spawnCount = 0;
  let poseIndex = 0;
  let pose: PoseId = 'reach';
  let card: CardId = 'reach';
  let cardSide = -1;
  let cardScale = 0;
  let locks = 0;
  let praise = 0;
  let worldId: WorldId | null = null;
  let handZ = 0.2;

  function syncWorld(): void {
    const info = world.current;
    if (info.id === worldId) return;
    worldId = info.id;
    hud.setWorld(info);
    suit.setAccent(info.accent);
    clearItems(false);
  }

  function clearItems(sparkle: boolean): void {
    for (const item of items) {
      if (item.active && sparkle) effects.burst(item.group.position.x, item.group.position.y, item.group.position.z, item.glow, 8, 0.6);
      item.active = false;
      item.group.visible = false;
    }
    spawnWait = 0.6;
  }

  function updateBounds(z: number): void {
    camera.getWorldDirection(forward);
    visibleBounds(bounds, camera.fov, camera.aspect, camera.position.y, camera.position.z, forward.y / -forward.z, z);
  }

  function spawn(item: Item): void {
    const rootX = suit.root.position.x;
    updateBounds(handZ);
    const side = spawnCount % 2 ? 1 : -1;
    // Pick the candidate farthest from gloves and other items.
    let bestX = 0, bestY = 0, best = -1;
    for (let attempt = 0; attempt < 8; attempt++) {
      spawnPosition(spot, rootX, side, Math.random(), Math.random(), bounds);
      let clear = 1;
      for (const other of items) {
        if (other.active) clear = Math.min(clear, Math.hypot(spot.x - other.baseX, spot.y - other.baseY));
      }
      for (const hand of hands) clear = Math.min(clear, Math.hypot(spot.x - hand.x, spot.y - hand.y));
      if (clear > best) {
        best = clear;
        bestX = spot.x;
        bestY = spot.y;
      }
      if (clear > 0.4) break;
    }
    const kind = kinds[world.current.id][spawnCount % 2];
    spawnCount++;
    item.mesh.geometry = kind.geometry;
    item.mesh.material.emissiveIntensity = kind.emissive;
    item.glow = kind.glow;
    item.halo.material.color.setHex(kind.glow);
    item.ring.material.color.setHex(kind.glow);
    item.active = true;
    item.age = 0;
    item.baseX = bestX;
    item.baseY = bestY;
    item.phase = Math.random() * Math.PI * 2;
    item.group.position.set(bestX, bestY, handZ);
    item.group.scale.setScalar(0.01);
    item.group.visible = true;
    effects.burst(bestX, bestY, handZ, kind.glow, 10, 0.5);
  }

  /** Moves, animates and collects items. Returns how many were collected this frame. */
  function updateItems(dt: number, elapsed: number, spawning: boolean): number {
    const gravity = world.current.gravity;
    // Weaker gravity floats higher and slower.
    const amp = 0.025 + 0.07 / (1 + gravity);
    const rate = 0.9 + gravity * 0.45;
    let collected = 0;
    let count = 0;
    for (const item of items) if (item.active) count++;

    if (spawning) {
      spawnWait -= dt;
      if (spawnWait <= 0 && count < Math.min(MAX_ITEMS, GOAL - m.score) && (count < 2 || m.score > 0)) {
        for (const item of items) {
          if (!item.active) {
            spawn(item);
            break;
          }
        }
        spawnWait = 0.9;
      }
    }

    for (const item of items) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age > DRIFT_AFTER_S) {
        const a = hands[0], b = hands[1];
        const hand =
          Math.hypot(a.x - item.baseX, a.y - item.baseY) < Math.hypot(b.x - item.baseX, b.y - item.baseY) ? a : b;
        const dx = hand.x - item.baseX, dy = hand.y - item.baseY;
        const d = Math.hypot(dx, dy);
        if (d > 0.01) {
          const step = Math.min(d, DRIFT_SPEED * dt);
          item.baseX += (dx / d) * step;
          item.baseY += (dy / d) * step;
        }
      }
      const t = elapsed * rate + item.phase;
      const bob = gravity > 0 ? (Math.abs(Math.sin(t)) - 0.5) * amp * 2 : Math.sin(t) * amp;
      const sway = gravity > 0 ? 0 : Math.cos(t * 0.7) * amp;
      const x = item.baseX + sway, y = item.baseY + bob;
      const pop = Math.min(1, item.age / 0.45);
      const scale = pop * (1 + Math.sin(pop * Math.PI) * 0.45);
      item.group.position.set(x, y, handZ);
      item.group.scale.setScalar(Math.max(0.01, scale * 1.15));
      item.mesh.rotation.set(Math.sin(t * 0.6) * 0.25, gravity > 0 ? Math.sin(elapsed * 1.3 + item.phase) * 0.7 : elapsed * 0.9, gravity > 0 ? 0 : Math.sin(t * 0.4) * 0.5);
      item.halo.scale.setScalar(0.5 + Math.sin(elapsed * 4 + item.phase) * 0.05);
      item.ring.scale.setScalar(0.38 + Math.sin(elapsed * 3 + item.phase) * 0.03);
      item.ring.material.rotation = elapsed * 0.8;

      if (item.age > 0.4 && (isTouching(x, y, hands[0].x, hands[0].y) || isTouching(x, y, hands[1].x, hands[1].y))) {
        item.active = false;
        item.group.visible = false;
        effects.burst(x, y, handZ, item.glow, 46, 1.7);
        sound.play('collect');
        collected++;
        spawnWait = Math.max(spawnWait, 0.5);
      }
    }
    return collected;
  }

  function startPose(frame: PlayerFrame): void {
    pose = POSES[poseIndex++ % POSES.length];
    card = pose === 'star' && !legsVisible(frame.joints) ? 'starArms' : pose;
    pictogram.show(card);
    cardSide = suit.root.position.x > 0.05 ? -1 : suit.root.position.x < -0.05 ? 1 : -1;
    clearItems(true);
    praise = 0;
    hud.setPrompt(...POSE_TEXT[pose]);
    sound.play('whoosh');
  }

  function placeCard(dt: number, elapsed: number): void {
    const want = m.phase === 'play' && m.pose === 'active' ? 1 : 0;
    cardScale = THREE.MathUtils.damp(cardScale, want, 10, dt);
    pictogram.mesh.visible = cardScale > 0.02;
    if (!pictogram.mesh.visible) return;
    if (pose === 'wave') pictogram.show(Math.floor(elapsed * 2.5) % 2 ? 'waveB' : 'wave');
    // Pin to a screen position at a fixed distance in front of the camera.
    const portrait = camera.aspect < 1;
    const d = 3;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
    const halfW = halfH * camera.aspect;
    const height = (portrait ? Math.min(halfW * 0.6, halfH * 0.42) : halfH * 0.72) * cardScale;
    const sx = portrait ? 0.66 : 0.58;
    pictogram.mesh.position
      .set(cardSide * halfW * sx, halfH * (portrait ? 0.34 : -0.02) + Math.sin(elapsed * 2.5) * 0.012, -d)
      .applyMatrix4(camera.matrixWorld);
    pictogram.mesh.quaternion.copy(camera.quaternion);
    pictogram.mesh.scale.setScalar(height);
  }

  function toAttract(): void {
    suit.setAssembly(0);
    hud.setPhase('attract');
    hud.setScore(0, GOAL);
    hud.setRing(0);
    hud.setPrompt('Step onto the footprints!', '¡Párate sobre las huellas!');
    clearItems(false);
    effects.clear();
    praise = 0;
  }

  function toPlay(): void {
    suit.setAssembly(1);
    hud.setPhase('play');
    hud.setScore(m.score, GOAL);
    hud.setRing(0);
    hud.setPrompt('Touch the treasures!', '¡Toca los tesoros!');
    praise = 3.5;
    spawnWait = 0.4;
  }

  function handle(events: number, frame: PlayerFrame): void {
    if (events & EV.ATTRACT) toAttract();
    if (events & EV.SUITUP) {
      suit.setAssembly(0);
      clearItems(false);
      effects.clear();
      hud.setPhase('suitup');
      hud.setScore(0, GOAL);
      hud.setPrompt('Suiting up… hold still!', 'Poniendo el traje…');
      sound.play('whoosh');
      locks = 0;
    }
    if (events & EV.PLAY) {
      if (events & EV.ADVANCE) {
        world.setWorld(nextWorldId(world.current.id));
        sound.play('whoosh');
        syncWorld();
      } else {
        effects.burst(suit.root.position.x, 1.35, 0.4, world.current.accent, 70, 2.2);
        sound.play('success');
      }
      toPlay();
    }
    if (events & EV.CELEBRATE) {
      clearItems(true);
      updateBounds(0);
      effects.celebrate(bounds.halfW, world.current.gravity);
      hud.setPhase('celebrate');
      hud.setScore(m.score, GOAL);
      hud.setRing(1);
      hud.setPrompt('Great job, astronaut!', '¡Buen trabajo, astronauta!');
      sound.play('success');
      praise = 0;
    }
    if (events & EV.POSE_START) startPose(frame);
    if (events & (EV.POSE_DONE | EV.POSE_SKIP)) {
      if (events & EV.POSE_DONE) {
        effects.burst(suit.root.position.x - 0.5, 1.7, 0.4, 0xffd23a, 45, 1.8);
        effects.burst(suit.root.position.x + 0.5, 1.7, 0.4, 0x66ffee, 45, 1.8);
        sound.play('success');
        hud.setPrompt('Awesome!', '¡Genial!');
      } else {
        sound.play('whoosh');
        hud.setPrompt('Nice moves!', '¡Qué bien te mueves!');
      }
      hud.setRing(0);
      praise = 1.8;
      spawnWait = 1.2;
    }
  }

  syncWorld();
  toAttract();

  return {
    get phase() {
      return m.phase;
    },
    update(frame, dt, elapsed) {
      syncWorld();
      suit.getHand('L', hands[0]);
      suit.getHand('R', hands[1]);
      handZ = THREE.MathUtils.damp(handZ, THREE.MathUtils.clamp((hands[0].z + hands[1].z) / 2, 0, 0.6), 3, dt);

      let collected = 0;
      if (m.phase === 'play' && frame.present) collected = updateItems(dt, elapsed, m.pose !== 'active' && praise < 1.2);
      const matched = m.pose === 'active' && judgePose(pose, frame.joints);
      const events = stepMachine(m, dt, frame.present, collected, matched);
      if (collected) hud.setScore(m.score, GOAL);
      if (events) handle(events, frame);

      if (m.phase === 'attract') {
        if (m.time > ATTRACT_CYCLE_S) {
          m.time = 0;
          world.setWorld(nextWorldId(world.current.id));
          syncWorld();
        }
      } else if (m.phase === 'suitup') {
        const t = Math.min(1, m.time / SUITUP_S);
        suit.setAssembly(t);
        hud.setRing(t);
        while (locks < LOCKS.length && t >= LOCKS[locks]) {
          locks++;
          sound.play('lock');
          effects.burst(suit.root.position.x, 0.25 + locks * 0.32, 0.4, world.current.accent, 14, 1.1);
        }
      } else if (m.phase === 'play') {
        if (m.pose === 'active') hud.setRing(m.hold / POSE_HOLD_S);
        if (praise > 0 && m.pose !== 'active') {
          praise -= dt;
          if (praise <= 0) hud.setPrompt();
        }
      }

      placeCard(dt, elapsed);
      const pixels = typeof devicePixelRatio === 'number' ? Math.min(devicePixelRatio, 1.5) : 1;
      // Pixels per metre at 1 m for the current viewport.
      const scale = (innerHeight * pixels) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      effects.update(dt, scale);
    },
    nextWorld() {
      world.setWorld(nextWorldId(world.current.id));
      sound.play('whoosh');
      syncWorld();
      effects.clear();
      if (m.phase === 'attract') {
        m.time = 0;
        return;
      }
      resetRound(m);
      if (m.phase !== 'suitup') {
        m.phase = 'play';
        m.time = 0;
        toPlay();
      }
    },
    dispose() {
      root.removeFromParent();
      effects.dispose();
      pictogram.dispose();
      for (const pair of Object.values(kinds)) for (const k of pair) k.geometry.dispose();
      for (const item of items) {
        item.mesh.material.dispose();
        item.halo.material.map?.dispose();
        item.ring.material.map?.dispose();
        item.halo.material.dispose();
        item.ring.material.dispose();
      }
    },
  };
}
