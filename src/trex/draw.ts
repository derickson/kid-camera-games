/** Procedural pseudo-3D forest and front-facing T. rexes, in screen units (see logic.ts). */
import {
  FLOOR, HORIZON, nextTreat, project, solveChain, twoBone, type Point, type State, type Treat,
} from './logic';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const COLORS = ['#ff4d6d', '#ffcc33', '#3ddcc0', '#4da6ff', '#c06bff'];
/** Skin, shade, belly. */
const SKINS = [['#77b83c', '#4d8426', '#e6dc8c'], ['#e07a3a', '#a84d1d', '#ffdca0'], ['#4aa6c8', '#2a6f91', '#c9ecd8']];

function ellipse(g: G, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
  g.fill();
}

function poly(g: G, fill: string, points: number[]): void {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.fill();
}

const rnd = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const NEAR = 0.45, FAR = 6;

/** Sky, floor and the trail narrowing to the vanishing point. */
export function drawGround(g: G, travel: number, halfW: number, top: number, bottom: number): void {
  const sky = g.createLinearGradient(0, top, 0, HORIZON);
  sky.addColorStop(0, '#5fb6e8');
  sky.addColorStop(1, '#f3f7c8');
  g.fillStyle = sky;
  g.fillRect(-halfW, top, halfW * 2, HORIZON - top);
  for (let x = -halfW, i = 0; x < halfW + 0.2; x += 0.17, i++) ellipse(g, x, HORIZON, 0.16, 0.05 + rnd(i) * 0.08, '#7fae7a');
  const floor = g.createLinearGradient(0, HORIZON, 0, bottom);
  floor.addColorStop(0, '#8fbf78');
  floor.addColorStop(1, '#2f6b2c');
  g.fillStyle = floor;
  g.fillRect(-halfW, HORIZON, halfW * 2, bottom - HORIZON);

  const half = Math.min(0.7, halfW * 0.95);
  const near = project(half, FLOOR, 0.35);
  poly(g, '#b98d5a', [0, HORIZON, near.x, near.y, -near.x, near.y]);
  // Ruts and pebbles sliding away sell the motion.
  for (let i = 0; i < 36; i++) {
    const z = NEAR + ((i * 0.157 + travel) % (FAR - NEAR));
    const lane = (rnd(i) * 2 - 1) * half * 0.85;
    const p = project(lane, FLOOR, z);
    g.globalAlpha = Math.min(1, (FAR - z) / 2);
    ellipse(g, p.x, p.y, (0.015 + rnd(i + 5) * 0.03) * p.scale, 0.006 * p.scale, i % 3 ? '#96693d' : '#d8b37c');
  }
  g.globalAlpha = 1;
}

function tree(g: G, x: number, z: number, seed: number): void {
  const base = project(x, FLOOR, z);
  const s = base.scale;
  const h = (1 + rnd(seed) * 0.4) * s;
  const haze = Math.min(1, Math.max(0, (z - 1) / (FAR - 1)));
  const mix = (a: number[]) => `rgb(${a.map((v, i) => Math.round(v + ([170, 205, 165][i] - v) * haze)).join(',')})`;
  poly(g, mix([104, 70, 44]), [base.x - 0.05 * s, base.y, base.x - 0.025 * s, base.y - h, base.x + 0.025 * s, base.y - h, base.x + 0.05 * s, base.y]);
  const leaf = [mix([35, 105, 50]), mix([52, 132, 58]), mix([74, 150, 62])];
  for (let i = 0; i < 6; i++) {
    ellipse(g, base.x + (rnd(seed + i) - 0.5) * 0.34 * s, base.y - h + (rnd(seed + i + 9) - 0.5) * 0.26 * s,
      0.15 * s, 0.11 * s, leaf[i % 3]);
  }
  for (let k = -2; k <= 2; k++) {
    ellipse(g, base.x + k * 0.045 * s, base.y - 0.02 * s, 0.075 * s, 0.018 * s, leaf[1 + (k & 1)], -Math.PI / 2 + k * 0.6);
  }
}

function stump(g: G, treat: Treat): void {
  const base = project(treat.x, FLOOR, treat.z);
  const topY = treat.kind === 'fruit' ? treat.y + 0.055 : 0.84;
  const top = project(treat.x, topY, treat.z);
  const s = base.scale;
  poly(g, '#7a4f2c', [base.x - 0.09 * s, base.y, top.x - 0.06 * s, top.y, top.x + 0.06 * s, top.y, base.x + 0.09 * s, base.y]);
  ellipse(g, base.x, base.y, 0.09 * s, 0.022 * s, '#7a4f2c');
  ellipse(g, top.x, top.y, 0.06 * s, 0.022 * s, '#d8a867');
  g.strokeStyle = '#9c6b39';
  g.lineWidth = 0.005 * s;
  g.beginPath();
  g.ellipse(top.x, top.y, 0.032 * s, 0.011 * s, 0, 0, TAU);
  g.stroke();
}

function prize(g: G, treat: Treat, t: number): void {
  if (treat.kind === 'fruit' && treat.taken >= 0) return;
  const free = Math.max(0, treat.taken);
  const p = project(treat.x + Math.sin(free * 3) * 0.04, treat.y - free * free * 0.12 - free * 0.12, treat.z);
  const s = p.scale;
  const color = COLORS[treat.color];
  if (treat.kind === 'balloon') {
    const tie = treat.taken < 0 ? project(treat.x, 0.84, treat.z) : { x: p.x - 0.01 * s, y: p.y + 0.16 * s };
    g.strokeStyle = '#fff';
    g.lineWidth = 0.004 * s;
    g.beginPath();
    g.moveTo(p.x, p.y + 0.07 * s);
    g.quadraticCurveTo(p.x + Math.sin(t * 3 + treat.color) * 0.03 * s, (p.y + tie.y) / 2, tie.x, tie.y);
    g.stroke();
    ellipse(g, p.x, p.y, 0.058 * s, 0.07 * s, color);
    poly(g, color, [p.x, p.y + 0.062 * s, p.x - 0.014 * s, p.y + 0.084 * s, p.x + 0.014 * s, p.y + 0.084 * s]);
    ellipse(g, p.x - 0.02 * s, p.y - 0.028 * s, 0.012 * s, 0.022 * s, 'rgba(255,255,255,0.7)', 0.5);
  } else {
    const hue = ['#e8333c', '#ff9a1f', '#ffd92e', '#8e3fd0', '#e8333c'][treat.color];
    ellipse(g, p.x, p.y, 0.052 * s, 0.05 * s, hue);
    ellipse(g, p.x - 0.018 * s, p.y - 0.018 * s, 0.013 * s, 0.01 * s, 'rgba(255,255,255,0.8)');
    ellipse(g, p.x + 0.018 * s, p.y - 0.055 * s, 0.026 * s, 0.011 * s, '#2f7d3a', -0.6);
  }
}

/** Trees and stumps, far to near; `front` selects those between the dinosaur and the camera. */
export function drawScenery(g: G, s: State, halfW: number, t: number, front: boolean): void {
  const items: { z: number; draw: () => void }[] = [];
  const side = Math.min(0.95, halfW + 0.12);
  const span = FAR - NEAR;
  for (let i = 0; i < 44; i++) {
    const along = Math.floor(i / 2) * (span / 22) + (i % 2) * 0.11 + s.travel;
    const z = NEAR + (along % span);
    const seed = i + Math.floor(along / span) * 13;
    const x = (i % 2 ? 1 : -1) * (side + rnd(seed) * 0.35);
    items.push({ z, draw: () => tree(g, x, z, seed) });
  }
  for (const treat of s.treats) {
    items.push({
      z: treat.z,
      draw: () => {
        // Close to the camera they are huge, so let Mom show through.
        g.globalAlpha = 0.5 + 0.5 * Math.min(1, Math.max(0, (treat.z - 0.7) / 0.25));
        stump(g, treat);
        prize(g, treat, t);
        g.globalAlpha = 1;
      },
    });
  }
  items.sort((a, b) => b.z - a.z);
  for (const item of items) if (item.z < 1 === front) item.draw();
}

/** A ring where the head needs to be for the next treat; it brightens as the treat arrives. */
export function drawTarget(g: G, s: State, t: number): void {
  const next = nextTreat(s);
  if (!next || s.phase !== 'play') return;
  const near = Math.min(1, Math.max(0, (next.z - 0.5) / 0.5));
  g.save();
  g.globalAlpha = 0.35 + near * 0.6;
  g.strokeStyle = '#fff6a0';
  g.lineWidth = 0.008 + near * 0.006;
  g.setLineDash([0.035, 0.024]);
  g.lineDashOffset = -t * 0.08;
  g.beginPath();
  g.arc(next.x, next.y, 0.085 + (1 - near) * 0.05, 0, TAU);
  g.stroke();
  g.restore();
}

function limb(g: G, a: Point, b: Point, c: Point, wa: number, wb: number, fill: string, edge: string): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [color, grow] of [[edge, 0.012], [fill, 0]] as const) {
    g.strokeStyle = color;
    g.lineWidth = wa + grow;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.lineWidth = wb + grow;
    g.beginPath();
    g.moveTo(b.x, b.y);
    g.lineTo(c.x, c.y);
    g.stroke();
  }
}

const neck: Point[] = Array.from({ length: 5 }, (_, i) => ({ x: 0, y: 0.74 - i * 0.04 }));

export function drawTrex(g: G, s: State, t: number, chew: number): void {
  const [skin, shade, belly] = SKINS[s.round % SKINS.length];
  const walking = s.phase !== 'waiting';
  const gait = walking ? s.travel * 40 : 0;
  const bob = walking ? Math.abs(Math.sin(gait)) * 0.018 : Math.sin(t * 1.6) * 0.005;
  const bx = s.bodyX;
  // The body crouches and stretches with the head.
  const by = 0.72 + (s.headY - 0.54) * 0.3 - bob;

  // Tail swaying out behind.
  const sway = Math.sin(gait * 0.5 + t) * 0.09;
  for (let i = 14; i >= 0; i--) {
    const k = i / 14;
    ellipse(g, bx - sway * k * 3 - k * k * 0.22 * Math.sign(sway || 1), by + 0.05 - k * 0.17, 0.085 * (1 - k * 0.85), 0.07 * (1 - k * 0.85), shade);
  }

  // Legs: feet follow a walk cycle and the knees are solved to reach them.
  for (const side of [-1, 1]) {
    const phase = gait + (side > 0 ? Math.PI : 0);
    const lift = walking ? Math.max(0, Math.sin(phase)) : 0;
    // A foot coming toward us grows and drops; a planted one slides back.
    const toward = walking ? Math.cos(phase) : 0;
    const grow = 1 + toward * 0.14 + lift * 0.08;
    const hip = { x: bx + side * 0.11, y: by + 0.02 };
    const foot = { x: s.bodyX * 0.5 + side * 0.19, y: 0.93 + toward * 0.025 - lift * 0.085 };
    const knee = twoBone(hip, foot, 0.15, 0.15, -side);
    limb(g, hip, knee, foot, 0.13, 0.078 * grow, skin, shade);
    ellipse(g, foot.x, foot.y + 0.012, 0.085 * grow, 0.042 * grow, skin);
    for (const toe of [-1, 0, 1]) {
      const cx = foot.x + toe * 0.05 * grow, cy = foot.y + 0.035 * grow;
      ellipse(g, cx, cy, 0.027 * grow, 0.023 * grow, skin);
      poly(g, '#fff4cf', [cx - 0.012, cy + 0.012, cx + 0.012, cy + 0.012, cx + toe * 0.006, cy + 0.044 * grow]);
    }
  }

  ellipse(g, bx, by - 0.02, 0.19, 0.17, shade);
  ellipse(g, bx, by - 0.025, 0.178, 0.16, skin);
  ellipse(g, bx, by + 0.015, 0.105, 0.115, belly);
  g.strokeStyle = 'rgba(120,100,30,0.35)';
  g.lineWidth = 0.006;
  for (let i = -1; i <= 3; i++) {
    g.beginPath();
    g.arc(bx, by - 0.09 + i * 0.038, 0.11, Math.PI * 0.3, Math.PI * 0.7);
    g.stroke();
  }

  // Neck: a chain from the chest that bends to wherever the head is.
  solveChain(neck, { x: bx, y: by - 0.08 }, { x: s.headX, y: s.headY + 0.03 }, Math.max(0.035, Math.hypot(s.headX - bx, s.headY - by + 0.11) / 3.7));
  for (let i = 0; i < neck.length - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const u = (i + k / 4) / (neck.length - 1);
      const x = neck[i].x + ((neck[i + 1].x - neck[i].x) * k) / 4;
      const y = neck[i].y + ((neck[i + 1].y - neck[i].y) * k) / 4;
      ellipse(g, x, y, 0.12 - u * 0.025, 0.1 - u * 0.02, skin);
    }
  }

  // Tiny arms, waggling as it walks.
  for (const side of [-1, 1]) {
    const shoulder = { x: bx + side * 0.15, y: by - 0.035 };
    const wag = Math.sin(gait + side) * 0.022 + (s.phase === 'party' ? Math.sin(t * 14 + side) * 0.04 : 0);
    const hand = { x: shoulder.x + side * 0.055, y: shoulder.y + 0.055 + wag };
    const elbow = twoBone(shoulder, hand, 0.06, 0.055, side);
    limb(g, shoulder, elbow, hand, 0.045, 0.035, skin, shade);
    for (const claw of [-1, 1]) {
      poly(g, '#fff4cf', [hand.x + claw * 0.016 - 0.008, hand.y + 0.008, hand.x + claw * 0.016 + 0.008, hand.y + 0.008, hand.x + claw * 0.022, hand.y + 0.036]);
    }
  }

  head(g, s, t, chew, skin, shade, bx);
}

/** The helper: scampers at Mom's feet and points at where her head should go. */
export function drawBaby(g: G, s: State, t: number): void {
  const [skin, shade, belly] = SKINS[(s.round + 1) % SKINS.length];
  const next = nextTreat(s);
  const walking = s.phase !== 'waiting';
  const gait = walking ? s.travel * 100 : 0;
  const hop = s.cheer > 0 || s.phase === 'party' ? Math.abs(Math.sin(t * 13)) * 0.06 : Math.abs(Math.sin(gait)) * 0.012;
  const x = s.babyX, y = 0.875 - hop;
  const look = next ? Math.max(-1, Math.min(1, (next.x - x) * 3)) : 0;

  ellipse(g, x, 0.965, 0.07, 0.014, 'rgba(0,0,0,0.2)');
  for (const side of [-1, 1]) {
    const lift = walking ? Math.max(0, Math.sin(gait + (side > 0 ? Math.PI : 0))) * 0.03 : 0;
    const hip = { x: x + side * 0.035, y: y + 0.025 };
    const foot = { x: x + side * 0.055, y: 0.955 - lift - hop };
    limb(g, hip, twoBone(hip, foot, 0.04, 0.04, -side), foot, 0.042, 0.028, skin, shade);
    ellipse(g, foot.x, foot.y + 0.004, 0.03, 0.016, skin);
  }
  ellipse(g, x, y, 0.062, 0.06, skin);
  ellipse(g, x, y + 0.012, 0.036, 0.038, belly);

  // One arm points at the next treat's spot, the other waggles.
  const pointing = next && s.phase === 'play' ? (next.x >= x ? 1 : -1) : 0;
  for (const side of [-1, 1]) {
    const shoulder = { x: x + side * 0.048, y: y - 0.008 };
    let hand = { x: shoulder.x + side * 0.03, y: shoulder.y + 0.028 + Math.sin(t * 9 + side) * 0.01 };
    if (next && side === pointing) {
      const dx = next.x - shoulder.x, dy = next.y - shoulder.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = 0.095 + Math.sin(t * 10) * 0.012;
      hand = { x: shoulder.x + (dx / d) * reach, y: shoulder.y + (dy / d) * reach };
    }
    limb(g, shoulder, twoBone(shoulder, hand, 0.05, 0.048, side), hand, 0.024, 0.018, skin, shade);
    ellipse(g, hand.x, hand.y, 0.014, 0.014, '#fff4cf');
  }

  const hx = x + look * 0.012, hy = y - 0.085;
  ellipse(g, hx, hy, 0.068, 0.054, shade);
  ellipse(g, hx, hy - 0.002, 0.063, 0.05, skin);
  ellipse(g, hx, hy + 0.026, 0.048, 0.028, skin);
  // Mouth open in an excited chirp.
  const chirp = next || s.cheer > 0 ? 0.008 + Math.abs(Math.sin(t * 7)) * 0.01 : 0.003;
  ellipse(g, hx, hy + 0.033, 0.028, chirp, '#5c1230');
  for (const tx of [-0.016, 0, 0.016]) poly(g, '#fffbe8', [hx + tx - 0.005, hy + 0.033 - chirp, hx + tx + 0.005, hy + 0.033 - chirp, hx + tx, hy + 0.042 - chirp]);
  for (const side of [-1, 1]) {
    ellipse(g, hx + side * 0.028, hy - 0.022, 0.02, 0.022, '#fff');
    ellipse(g, hx + side * 0.028 + look * 0.007, hy - 0.022, 0.011, 0.013, '#18240f');
    ellipse(g, hx + side * 0.028 + look * 0.007 - 0.004, hy - 0.027, 0.004, 0.004, '#fff');
  }
  if (next && s.phase === 'play') {
    g.fillStyle = '#ffe14d';
    g.font = '900 0.07px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.strokeStyle = '#3a2a00';
    g.lineWidth = 0.012;
    const bounce = Math.abs(Math.sin(t * 6)) * 0.015;
    g.strokeText('!', hx + pointing * -0.075, hy - 0.035 - bounce);
    g.fillText('!', hx + pointing * -0.075, hy - 0.035 - bounce);
  }
}

function head(g: G, s: State, t: number, chew: number, skin: string, shade: string, bx: number): void {
  const open = chew > 0 ? Math.abs(Math.sin(chew * 18)) * 0.8 : s.jaw;
  const drop = 0.012 + open * 0.085;
  g.save();
  g.translate(s.headX, s.headY);
  g.rotate((s.headX - bx) * 0.9);

  // Lower jaw and mouth behind the snout.
  ellipse(g, 0, 0.085 + drop, 0.13, 0.062, shade);
  ellipse(g, 0, 0.075 + drop, 0.125, 0.055, skin);
  ellipse(g, 0, 0.06 + drop * 0.5, 0.115, 0.02 + drop * 0.6, '#5c1230');
  ellipse(g, 0, 0.07 + drop * 0.85, 0.065, 0.012 + open * 0.02, '#ff7a93');
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.025, y = 0.058 + drop * 0.98 - Math.abs(i) * 0.002;
    poly(g, '#fffbe8', [x - 0.012, y + 0.014, x + 0.012, y + 0.014, x, y - 0.018]);
  }

  // Skull, brows and broad snout.
  ellipse(g, 0, -0.045, 0.158, 0.118, shade);
  ellipse(g, 0, -0.048, 0.148, 0.11, skin);
  ellipse(g, 0, 0.022, 0.14, 0.072, shade);
  ellipse(g, 0, 0.015, 0.132, 0.066, skin);
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.028, y = 0.062 - i * i * 0.0012;
    poly(g, '#fffbe8', [x - 0.013, y, x + 0.013, y, x, y + (i % 2 ? 0.026 : 0.038)]);
  }
  for (const side of [-1, 1]) {
    ellipse(g, side * 0.085, -0.082, 0.052, 0.052, shade);
    if (s.phase === 'waiting') {
      g.strokeStyle = '#14230c';
      g.lineWidth = 0.01;
      g.beginPath();
      g.arc(side * 0.082, -0.09, 0.028, 0.3, Math.PI - 0.3);
      g.stroke();
    } else {
      ellipse(g, side * 0.082, -0.076, 0.036, 0.038, '#fff');
      ellipse(g, side * 0.076, -0.072, 0.02, 0.023, '#18240f');
      ellipse(g, side * 0.076 - 0.007, -0.082, 0.007, 0.007, '#fff');
    }
    ellipse(g, side * 0.087, -0.122, 0.055, 0.019, shade, side * 0.25);
    ellipse(g, side * 0.042, 0.006, 0.013, 0.018, shade, side * 0.5);
    ellipse(g, side * 0.11, 0.0, 0.022, 0.015, 'rgba(255,110,130,0.5)');
  }
  for (const [x, y] of [[-0.02, -0.11], [0.025, -0.125], [0, -0.075], [0.045, -0.04], [-0.05, -0.038]]) ellipse(g, x, y, 0.009, 0.008, shade);
  if (s.phase === 'waiting') {
    g.fillStyle = '#fff';
    g.font = '800 0.05px system-ui';
    g.fillText('z', 0.15, -0.12 + Math.sin(t * 2) * 0.01);
  }
  g.restore();
}
