import '../menu/button';
import { createCameraSource } from '../tracking';
import { createPlayerFrame } from '../tracking/frame';
import type { PlayerSource } from '../types';
import { createSound } from '../ui/sound';
import { drawBackdrop, drawDino, drawForeground, drawGround, drawTree } from './draw';
import { createState, dinoX, EV, GOAL, NECK, NECK_Y, step } from './logic';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const g = canvas.getContext('2d')!;
const sound = createSound();
const state = createState();

/** The unit square is centred; extra width or height is just more scenery. */
let unit = 1, halfW = 0.5, top = 0, bottom = 1;
function resize(): void {
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(innerWidth * ratio);
  canvas.height = Math.round(innerHeight * ratio);
  unit = Math.min(canvas.width, canvas.height);
  halfW = canvas.width / unit / 2;
  top = -(canvas.height - unit) / 2 / unit;
  bottom = top + canvas.height / unit;
}
addEventListener('resize', resize);
resize();

addEventListener('pointerdown', () => sound.unlock());
addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.key === 'f' && !e.metaKey && !e.ctrlKey) {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }
});

/** No camera: a pretend child who raises an arm to the height of the next fruit. */
function createDemoArm(): PlayerSource {
  const frame = createPlayerFrame();
  let angle = -1.3;
  return {
    async start() {},
    update() {
      const base = dinoX(halfW) + 0.13;
      const next = state.trees
        .flatMap((tree) => tree.fruit.map((f) => ({ ...f, x: tree.x + f.dx })))
        .filter((f) => !f.eaten && f.x > base + 0.05)
        .sort((a, b) => a.x - b.x)[0];
      if (next) angle += (Math.asin(Math.min(1, (NECK_Y - next.y) / NECK)) - angle) * 0.08;
      frame.present = true;
      const set = (name: keyof typeof frame.joints, x: number, y: number) => {
        frame.joints[name].pos.set(x, y, 0);
        frame.joints[name].confidence = 1;
      };
      set('shoulderL', 0.15, 0.4);
      set('elbowL', 0.15 + Math.cos(angle - 0.15) * 0.22, 0.4 + Math.sin(angle - 0.15) * 0.22);
      set('wristL', 0.15 + Math.cos(angle) * 0.44, 0.4 + Math.sin(angle) * 0.44);
      return frame;
    },
    dispose() {},
  };
}

const source = new URLSearchParams(location.search).has('demo') ? createDemoArm() : createCameraSource();

interface Bit { x: number; y: number; vx: number; vy: number; life: number; color: string; }
const bits: Bit[] = [];
function burst(x: number, y: number, count: number, speed: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    bits.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed, life: 0.5 + Math.random() * 1.2,
      color: ['#ff4d5e', '#ffdc2e', '#ff9a1f', '#8e3fd0', '#fff'][i % 5],
    });
  }
}

function text(en: string, es: string, y: number, size: number): void {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#1d3b33';
  for (const [line, dy, k, color] of [[en, 0, 1, '#fff'], [es, 1.05, 0.62, '#ffe14d']] as const) {
    g.font = `800 ${size * k}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    g.lineWidth = size * k * 0.22;
    g.fillStyle = color;
    g.strokeText(line, 0, y + size * dy);
    g.fillText(line, 0, y + size * dy);
  }
}

let last = performance.now();
let t = 0;
let chew = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  t += dt;
  const player = source.update(now);
  const events = step(state, player.present, player.joints, dt, halfW);
  if (events & EV.ARRIVE) sound.play('whoosh');
  if (events & EV.BITE) {
    sound.play('collect');
    chew = 0.45;
    burst(state.headX + 0.05, state.headY, 16, 0.25);
  }
  if (events & EV.PARTY) sound.play('success');
  chew = Math.max(0, chew - dt);
  if (state.phase === 'party' && Math.random() < dt * 9) burst((Math.random() * 2 - 1) * halfW, 0.3, 18, 0.35);

  g.setTransform(unit, 0, 0, unit, canvas.width / 2, -top * unit);
  drawBackdrop(g, state, halfW, top, t);
  drawGround(g, state, halfW, bottom);
  for (const tree of state.trees) drawTree(g, tree, t);
  drawDino(g, state, halfW, t, chew);
  drawForeground(g, state, halfW, bottom);
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i];
    p.life -= dt;
    p.vy += 0.9 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) {
      bits.splice(i, 1);
      continue;
    }
    g.fillStyle = p.color;
    g.fillRect(p.x, p.y, 0.013, 0.013);
  }

  g.setTransform(1, 0, 0, 1, canvas.width / 2, 0);
  const y = (v: number) => (v - top) * unit;
  if (state.phase === 'waiting') {
    text('Stand up and be a dinosaur!', '¡Levántate y sé un dinosaurio!', y(0.42), unit * 0.052);
  } else if (state.phase === 'party') {
    text('ROAR! Full tummy!', '¡GRRR! ¡Barriga llena!', y(0.42), unit * 0.075);
  } else if (state.score < 2) {
    text('Raise your arm to eat!', '¡Levanta el brazo para comer!', y(0.925), unit * 0.042);
  }
  if (state.phase !== 'waiting' && state.score >= 2) {
    const r = unit * 0.015;
    for (let i = 0; i < GOAL; i++) {
      g.beginPath();
      g.arc((i - (GOAL - 1) / 2) * r * 2.5, y(0.97), r, 0, Math.PI * 2);
      g.fillStyle = i < state.score ? '#ffe14d' : 'rgba(40,20,0,0.35)';
      g.fill();
    }
  }
  requestAnimationFrame(frame);
}

function status(en: string, es: string): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#2f6f62';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(1, 0, 0, 1, canvas.width / 2, 0);
  text(en, es, canvas.height * 0.45, unit * 0.045);
}

status('Waking the dinosaur…', 'Despertando al dinosaurio…');
source.start().then(
  () => {
    last = performance.now();
    requestAnimationFrame(frame);
  },
  (error: unknown) => {
    console.error(error);
    status(error instanceof Error ? error.message : 'The camera could not start.', 'Permite la cámara y vuelve a cargar.');
  },
);

if (import.meta.env.DEV) Object.assign(window, { dino: state });
