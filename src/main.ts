import * as THREE from 'three';
import './menu/button';
import { createGame } from './game';
import { createSuit } from './suit';
import { createCameraSource, createDemoSource } from './tracking';
import type { PlayerSource, WorldId } from './types';
import { createHud, createSound } from './ui';
import { createWorldStage } from './world';

/** How far the suit walks sideways as the child moves across the camera view, in metres. */
const WALK_RANGE = 0.8;
/** The framing must always contain this box around the suit, including raised arms. */
const FRAME_HEIGHT = 2.75;
const FRAME_WIDTH = 2.3;

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);

function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distance = Math.max(FRAME_HEIGHT / 2 / tan, FRAME_WIDTH / 2 / (tan * camera.aspect));
  camera.position.set(0, 1.2, distance);
  camera.lookAt(0, 1.15, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
addEventListener('resize', resize);
resize();

const hud = createHud(document.querySelector<HTMLElement>('#hud')!);
const sound = createSound();
const world = createWorldStage(renderer, scene);
const suit = createSuit();
scene.add(world.root, suit.root);

const requestedWorld = params.get('world');
if (requestedWorld === 'mars' || requestedWorld === 'moon' || requestedWorld === 'orbit') {
  world.setWorld(requestedWorld satisfies WorldId, true);
}
const game = createGame({ scene, camera, suit, world, hud, sound });

let muted = false;
addEventListener('pointerdown', () => sound.unlock());
addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'f') {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  } else if (e.key === 'n') game.nextWorld();
  else if (e.key === 'm') sound.setMuted((muted = !muted));
});

// Kiosk laptops must not dim. The lock is dropped whenever the page is hidden.
async function keepAwake(): Promise<void> {
  if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', () => void keepAwake());
void keepAwake();

function run(source: PlayerSource): void {
  let last = performance.now();
  let elapsed = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
    last = now;
    elapsed += dt;
    const frame = source.update(now);
    const targetX = frame.present ? THREE.MathUtils.clamp(frame.screenX, -1, 1) * WALK_RANGE * Math.min(1, camera.aspect) : 0;
    suit.root.position.x = THREE.MathUtils.damp(suit.root.position.x, targetX, 8, dt);
    suit.update(frame, dt);
    suit.root.updateMatrixWorld(true);
    game.update(frame, dt, elapsed);
    world.update(dt, elapsed);
    renderer.render(scene, camera);
  });
}

async function boot(): Promise<void> {
  const source: PlayerSource = params.has('demo') ? createDemoSource() : createCameraSource();
  hud.setStatus('Getting the space suit ready… / Preparando el traje espacial…');
  try {
    await source.start();
  } catch (error) {
    source.dispose();
    console.error(error);
    hud.setStatus(error instanceof Error ? error.message : String(error), true);
    return;
  }
  hud.setStatus();
  run(source);
}
void boot();

if (import.meta.env.DEV) Object.assign(window, { mirror: { renderer, scene, camera, suit, world, game } });
