import '../menu/button';
import { createSound } from '../ui/sound';
import { drawBelt, drawCandy, drawFactory, drawMonster, drawTentacles, drawText } from './draw';
import { createCameraFace, createDemoFace, type FaceSource } from './face';
import { BELT_Y, CANDY_Y, createState, EV, GOAL, MOUTH_DROP, step } from './logic';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const g = canvas.getContext('2d')!;
const sound = createSound();
const state = createState();

/** World-to-pixel mapping: the unit square is centred; extra height or width is just scenery. */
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

/** The candy nearest the monster that is still on the belt. */
function nextCandy() {
  let best, distance = Infinity;
  for (const c of state.candies) {
    const d = Math.abs(c.x - state.monsterX);
    if (c.swallow < 0 && c.x < halfW && d < distance) {
      best = c;
      distance = d;
    }
  }
  return best;
}

const demo = new URLSearchParams(location.search).has('demo');
const source: FaceSource = demo
  ? createDemoFace(() => {
      const c = state.time > 1.5 ? nextCandy() : undefined;
      // Invert the head-to-monster mapping.
      return c
        ? { x: 0.5 + c.x / (2.4 * halfW), y: state.baseY + (CANDY_Y - MOUTH_DROP - 0.42) / 2.6 }
        : { x: 0.5, y: 0.45 };
    })
  : createCameraFace();

interface Crumb { x: number; y: number; vx: number; vy: number; life: number; color: string; }
const crumbs: Crumb[] = [];
function burst(x: number, y: number, count: number, speed: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random());
    crumbs.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed, life: 0.6 + Math.random() * 1.4,
      color: ['#ff4d8d', '#ffcc33', '#3ddc97', '#4da6ff', '#fff'][i % 5],
    });
  }
}

let last = performance.now();
let t = 0;
let chew = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  t += dt;
  const face = source.update(now);
  const events = step(state, face, dt, halfW);
  if (events & EV.ARRIVE) sound.play('whoosh');
  if (events & EV.BITE) sound.play('lock');
  if (events & EV.SWALLOW) {
    sound.play('collect');
    chew = 0.6;
    burst(state.monsterX, state.monsterY + MOUTH_DROP, 16, 0.3);
  }
  if (events & EV.PARTY) sound.play('success');
  chew = Math.max(0, chew - dt);
  if (state.phase === 'party' && Math.random() < dt * 9) burst((Math.random() * 2 - 1) * halfW, 0.2, 18, 0.35);

  g.setTransform(unit, 0, 0, unit, canvas.width / 2, -top * unit);
  drawFactory(g, halfW, top, bottom, t);
  drawBelt(g, halfW, bottom, t);
  const look = nextCandy() ?? { x: 0, y: BELT_Y };
  for (const c of state.candies) if (c.swallow < 0) drawCandy(g, c, t);
  drawTentacles(g, state);
  drawMonster(g, state, face, look, chew, t);
  // Candy stays in front of the monster so it can be seen going in.
  for (const c of state.candies) {
    if (c.swallow >= 0 || Math.hypot(c.x - state.monsterX, c.y - state.monsterY - MOUTH_DROP) < 0.2) drawCandy(g, c, t);
  }
  for (let i = crumbs.length - 1; i >= 0; i--) {
    const p = crumbs[i];
    p.life -= dt;
    p.vy += 0.9 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) {
      crumbs.splice(i, 1);
      continue;
    }
    g.fillStyle = p.color;
    g.fillRect(p.x, p.y, 0.014, 0.014);
  }

  // Text is drawn in pixels: font sizes below one pixel do not render reliably.
  g.setTransform(1, 0, 0, 1, canvas.width / 2, 0);
  const y = (v: number) => (v - top) * unit;
  if (state.phase === 'waiting') {
    drawText(g, 'Come feed the monster!', '¡Ven a alimentar al monstruo!', y(0.11), unit * 0.062);
  } else if (state.phase === 'party') {
    drawText(g, 'Yummy! Great job!', '¡Qué rico! ¡Muy bien!', y(0.11), unit * 0.08);
  } else if (state.score < 2) {
    drawText(g, 'Duck down and open wide!', '¡Agáchate y abre la boca!', y(0.11), unit * 0.055);
  }
  if (state.phase !== 'waiting') {
    // Score as candy pips, readable without numbers.
    const r = unit * 0.022;
    for (let i = 0; i < GOAL; i++) {
      g.beginPath();
      g.arc((i - (GOAL - 1) / 2) * r * 2.6, y(0.95), r, 0, Math.PI * 2);
      g.fillStyle = i < state.score ? '#ffd23a' : 'rgba(255,255,255,0.18)';
      g.fill();
    }
  }
  requestAnimationFrame(frame);
}

function status(en: string, es: string): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#2b1650';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(1, 0, 0, 1, canvas.width / 2, 0);
  drawText(g, en, es, canvas.height * 0.45, unit * 0.045);
}

status('Waking the monster…', 'Despertando al monstruo…');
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

if (import.meta.env.DEV) Object.assign(window, { monster: state });
