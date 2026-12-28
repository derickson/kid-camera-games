import '../menu/button';
import { createCameraFace, type FaceSource } from '../monster/face';
import { createSound } from '../ui/sound';
import { drawBaby, drawGround, drawScenery, drawTarget, drawTrex } from './draw';
import { createState, EV, GOAL, nextTreat, step } from './logic';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const g = canvas.getContext('2d')!;
const sound = createSound();
const state = createState();

/** The unit square is centred; extra width or height is just more forest. */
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

/** No camera: a pretend child who steers toward the next treat. */
function createDemoHead(): FaceSource {
  const face = { present: true, x: 0.5, y: 0.45, jaw: 0, roll: 0, blink: 0, smile: 0, brow: 0, pucker: 0 };
  return {
    async start() {},
    update(now) {
      const next = nextTreat(state);
      if (next && state.time > 1) {
        // Invert the head mapping.
        face.x += (0.5 + next.x / (2.4 * halfW) - face.x) * 0.08;
        face.y += (state.baseY + (next.y - 0.54) / 2.6 - face.y) * 0.08;
      }
      face.jaw = Math.sin(now / 300) > 0.4 ? 0.5 : 0;
      return face;
    },
  };
}

const source = new URLSearchParams(location.search).has('demo') ? createDemoHead() : createCameraFace();

interface Bit { x: number; y: number; vx: number; vy: number; life: number; color: string; }
const bits: Bit[] = [];
function burst(x: number, y: number, count: number, speed: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    bits.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed, life: 0.5 + Math.random() * 1.2,
      color: ['#ff4d6d', '#ffcc33', '#3ddcc0', '#4da6ff', '#fff'][i % 5],
    });
  }
}

function text(en: string, es: string, y: number, size: number): void {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#17331f';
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
let stride = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  t += dt;
  const events = step(state, source.update(now), dt, halfW);
  if (events & EV.ARRIVE) sound.play('whoosh');
  if (events & EV.EAT) {
    sound.play('collect');
    chew = 0.4;
    burst(state.headX, state.headY + 0.07, 14, 0.25);
  }
  if (events & EV.FREE) {
    sound.play('collect');
    burst(state.headX, state.headY - 0.1, 18, 0.3);
  }
  if (events & EV.PARTY) sound.play('success');
  // Heavy footfalls.
  const beat = Math.floor((state.travel * 40) / Math.PI);
  if (beat !== stride) {
    stride = beat;
    if (state.phase !== 'waiting') sound.play('step');
  }
  chew = Math.max(0, chew - dt);
  if (state.phase === 'party' && Math.random() < dt * 9) burst((Math.random() * 2 - 1) * halfW, 0.3, 18, 0.35);

  g.setTransform(unit, 0, 0, unit, canvas.width / 2, -top * unit);
  drawGround(g, state.travel, halfW, top, bottom);
  drawScenery(g, state, halfW, t, false);
  drawTrex(g, state, t, chew);
  drawBaby(g, state, t);
  drawScenery(g, state, halfW, t, true);
  drawTarget(g, state, t);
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
    text('Come be a T. rex!', '¡Ven a ser un T. rex!', y(0.13), unit * 0.07);
  } else if (state.phase === 'party') {
    text('ROAR! Great job!', '¡GRRR! ¡Muy bien!', y(0.13), unit * 0.08);
  } else if (state.score < 2) {
    text('Follow your baby: move your head!', '¡Sigue a tu bebé: mueve la cabeza!', y(0.11), unit * 0.045);
  }
  if (state.phase !== 'waiting') {
    const r = unit * 0.017;
    for (let i = 0; i < GOAL; i++) {
      g.beginPath();
      g.arc((i - (GOAL - 1) / 2) * r * 2.6, y(0.04), r, 0, Math.PI * 2);
      g.fillStyle = i < state.score ? '#ffe14d' : 'rgba(10,30,20,0.35)';
      g.fill();
    }
  }
  requestAnimationFrame(frame);
}

function status(en: string, es: string): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1d3b2a';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(1, 0, 0, 1, canvas.width / 2, 0);
  text(en, es, canvas.height * 0.45, unit * 0.045);
}

status('Waking the T. rex…', 'Despertando al T. rex…');
source.start().then(
  () => {
    last = performance.now();
    requestAnimationFrame(frame);
  },
  (error: unknown) => {
    console.error(error);
    status('The camera could not start. Allow it, then reload.', 'Permite la cámara y vuelve a cargar.');
  },
);

if (import.meta.env.DEV) Object.assign(window, { trex: state });
