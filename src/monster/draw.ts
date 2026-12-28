/** All art is procedural canvas drawing, in world units (see logic.ts). */
import { BELT_Y, BELT_SPEED, MOUTH_DROP, type Candy, type FaceInput, type State } from './logic';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const CANDY = ['#ff4d8d', '#ffcc33', '#3ddc97', '#4da6ff', '#b06bff'];
/** Fur, shade, belly, sucker. */
const MONSTERS = [
  ['#6fdc4a', '#2f9a2c', '#c8f7a0', '#f4ffb8'],
  ['#a368ff', '#5f2fc4', '#d9c2ff', '#ffb3e6'],
  ['#ff9a3d', '#d45a12', '#ffd8a8', '#fff0c2'],
  ['#35c8f0', '#1677b8', '#b5ecff', '#ffd1ec'],
];
const RADIUS = 0.18;

function ellipse(g: G, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
  g.fill();
}

export function drawFactory(g: G, halfW: number, top: number, bottom: number, t: number): void {
  const wall = g.createLinearGradient(0, top, 0, bottom);
  wall.addColorStop(0, '#2b1650');
  wall.addColorStop(0.55, '#6c2f86');
  wall.addColorStop(1, '#2a1238');
  g.fillStyle = wall;
  g.fillRect(-halfW, top, halfW * 2, bottom - top);

  // Slow candy-shop sunburst.
  g.save();
  g.translate(0, 0.45);
  g.rotate(t * 0.03);
  g.fillStyle = 'rgba(255,190,230,0.06)';
  for (let i = 0; i < 14; i++) {
    g.rotate(TAU / 14);
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 3, 0, TAU / 28);
    g.fill();
  }
  g.restore();

  // Twinkling bulbs along the top.
  for (let x = -halfW + 0.05, i = 0; x < halfW; x += 0.11, i++) {
    const y = 0.035 + Math.sin(i * 0.9) * 0.012;
    g.globalAlpha = (0.55 + 0.45 * Math.sin(t * 3 + i * 1.7)) * 0.35;
    ellipse(g, x, y, 0.028, 0.028, CANDY[i % 5]);
    g.globalAlpha = 1;
    ellipse(g, x, y, 0.011, 0.014, CANDY[i % 5]);
  }
}

export function drawBelt(g: G, halfW: number, bottom: number, t: number): void {
  const travel = t * BELT_SPEED;
  g.fillStyle = '#1c0e2b';
  for (const x of [-halfW * 0.7, 0, halfW * 0.7]) g.fillRect(x - 0.025, BELT_Y + 0.08, 0.05, bottom - BELT_Y);
  g.fillStyle = '#4a4560';
  g.fillRect(-halfW, BELT_Y, halfW * 2, 0.1);
  g.fillStyle = '#6b6585';
  for (let x = -halfW - (travel % 0.09); x < halfW; x += 0.09) {
    g.beginPath();
    g.moveTo(x, BELT_Y);
    g.lineTo(x + 0.03, BELT_Y);
    g.lineTo(x + 0.01, BELT_Y + 0.03);
    g.lineTo(x - 0.02, BELT_Y + 0.03);
    g.fill();
  }
  g.fillStyle = '#ffd23a';
  g.fillRect(-halfW, BELT_Y + 0.03, halfW * 2, 0.008);
  for (let x = -halfW + 0.04; x < halfW + 0.05; x += 0.13) {
    ellipse(g, x, BELT_Y + 0.07, 0.027, 0.027, '#cfc9e6');
    g.strokeStyle = '#3a3550';
    g.lineWidth = 0.007;
    const a = -travel / 0.027;
    g.beginPath();
    g.moveTo(x - Math.cos(a) * 0.022, BELT_Y + 0.07 - Math.sin(a) * 0.022);
    g.lineTo(x + Math.cos(a) * 0.022, BELT_Y + 0.07 + Math.sin(a) * 0.022);
    g.stroke();
  }
}

export function drawCandy(g: G, c: Candy, t: number): void {
  const color = CANDY[c.color];
  const s = c.swallow >= 0 ? Math.max(0.35, 1 - c.swallow * 2.2) : 1;
  g.save();
  g.translate(c.x, c.y);
  g.scale(s, s);
  if (c.kind === 0) {
    // Wrapped sweet.
    g.rotate(Math.sin(t * 2 + c.color) * 0.12);
    g.fillStyle = color;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(side * 0.035, 0);
      g.lineTo(side * 0.085, -0.035);
      g.lineTo(side * 0.085, 0.035);
      g.fill();
    }
    ellipse(g, 0, 0, 0.05, 0.042, color);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 0.011;
    g.beginPath();
    g.arc(-0.03, 0.02, 0.05, -1.4, 0);
    g.stroke();
  } else if (c.kind === 1) {
    // Lollipop.
    g.fillStyle = '#fff';
    g.fillRect(-0.006, 0, 0.012, 0.06);
    ellipse(g, 0, -0.012, 0.048, 0.048, color);
    g.strokeStyle = '#fff';
    g.lineWidth = 0.009;
    g.beginPath();
    for (let a = 0; a < 13; a += 0.3) {
      const r = a * 0.0032;
      g.lineTo(Math.cos(a + t) * r, -0.012 + Math.sin(a + t) * r);
    }
    g.stroke();
  } else if (c.kind === 2) {
    // Donut with sprinkles.
    ellipse(g, 0, 0, 0.056, 0.05, '#d99a52');
    ellipse(g, 0, -0.006, 0.05, 0.041, color);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      ellipse(g, Math.cos(a) * 0.033, -0.006 + Math.sin(a) * 0.027, 0.008, 0.003, i % 2 ? '#fff' : '#ffe14d', a * 2);
    }
    ellipse(g, 0, -0.004, 0.015, 0.012, '#6b3a2a');
  } else {
    // Gummy bear.
    for (const [x, y, r] of [[-0.024, -0.052, 0.014], [0.024, -0.052, 0.014], [0, -0.028, 0.033], [0, 0.018, 0.038], [-0.036, 0.008, 0.015], [0.036, 0.008, 0.015], [-0.022, 0.048, 0.017], [0.022, 0.048, 0.017]]) {
      ellipse(g, x, y, r, r, color);
    }
    ellipse(g, -0.012, -0.036, 0.008, 0.006, 'rgba(255,255,255,0.8)');
    ellipse(g, -0.011, -0.022, 0.004, 0.004, '#2a1030');
    ellipse(g, 0.011, -0.022, 0.004, 0.004, '#2a1030');
  }
  g.restore();
}

/** A tapering chain of circles along a cubic curve, with suckers. */
function tentacle(
  g: G, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
  fur: string, shade: string, sucker: string,
): void {
  const steps = 22;
  for (const pass of [0, 1, 2]) {
    for (let i = 0; i <= steps; i++) {
      const k = i / steps, j = 1 - k;
      const x = j * j * j * x0 + 3 * j * j * k * x1 + 3 * j * k * k * x2 + k * k * k * x3;
      const y = j * j * j * y0 + 3 * j * j * k * y1 + 3 * j * k * k * y2 + k * k * k * y3;
      const r = 0.046 * (1 - k * 0.78);
      if (pass === 0) ellipse(g, x, y, r + 0.007, r + 0.007, shade);
      else if (pass === 1) ellipse(g, x, y, r, r, fur);
      else if (i % 3 === 2) ellipse(g, x, y + r * 0.25, r * 0.45, r * 0.36, sucker);
    }
  }
}

/**
 * Six tentacles. They ripple faster with a lively face, rise with the eyebrows, and the
 * nearest one stretches out to haul in a bitten candy.
 */
export function drawTentacles(g: G, s: State): void {
  const [fur, shade, , sucker] = MONSTERS[s.round % MONSTERS.length];
  const grabbed = s.candies.find((c) => c.swallow >= 0);
  const party = s.phase === 'party' ? 1 : 0;
  const lift = Math.max(s.lift, party);
  for (const side of [-1, 1]) {
    for (let n = 0; n < 3; n++) {
      const phase = s.wave + n * 1.9 + (side > 0 ? 2.6 : 0);
      const swing = (0.028 + s.wiggle * 0.085 + party * 0.05) * (1 + n * 0.15);
      const bx = s.monsterX + side * RADIUS * (0.78 - n * 0.24);
      const by = s.monsterY + RADIUS * (0.25 + n * 0.3);
      let ex = s.monsterX + side * (0.36 - n * 0.075 + s.mouth * 0.04) + Math.sin(phase) * swing;
      let ey = s.monsterY + 0.02 + n * 0.1 - lift * (0.27 - n * 0.04) + Math.cos(phase * 1.3) * swing;
      const reaching = grabbed && n === 1 && (grabbed.x >= s.monsterX ? 1 : -1) === side;
      if (reaching) {
        ex = grabbed.x;
        ey = grabbed.y;
      }
      tentacle(
        g, bx, by,
        bx + side * 0.11, by + 0.08 + Math.sin(phase + 1) * swing,
        ex - side * 0.02 + Math.cos(phase + 2) * swing * 1.6, ey + 0.11 + Math.sin(phase + 2) * swing,
        ex, ey,
        fur, shade, sucker,
      );
    }
  }
}

export function drawMonster(g: G, s: State, face: FaceInput, look: { x: number; y: number }, chew: number, t: number): void {
  const [fur, shade, belly] = MONSTERS[s.round % MONSTERS.length];
  const R = RADIUS * (1 + s.score * 0.008);
  const asleep = s.phase === 'waiting';
  const breathe = 1 + Math.sin(t * (asleep ? 1.6 : 3)) * 0.015;
  const squash = Math.sin(chew * 22) * chew * 0.25;

  g.save();
  g.translate(s.monsterX, s.monsterY);
  g.rotate(asleep ? 0 : Math.max(-0.45, Math.min(0.45, face.roll)));
  g.scale(breathe * (1 + squash), breathe * (1 - squash));

  // Horns.
  for (const side of [-1, 1]) {
    g.fillStyle = '#fff1c9';
    g.beginPath();
    g.moveTo(side * R * 0.35, -R * 0.82);
    g.quadraticCurveTo(side * R * 0.62, -R * 1.5, side * R * 1.02, -R * 1.42);
    g.quadraticCurveTo(side * R * 0.72, -R * 1.15, side * R * 0.74, -R * 0.62);
    g.fill();
  }
  // Shaggy body.
  const body = g.createRadialGradient(-R * 0.35, -R * 0.45, R * 0.1, 0, 0, R * 1.25);
  body.addColorStop(0, fur);
  body.addColorStop(1, shade);
  g.fillStyle = body;
  g.beginPath();
  const tufts = 34;
  for (let i = 0; i <= tufts; i++) {
    const a = (i / tufts) * TAU;
    const mid = a - TAU / tufts / 2;
    const out = R * 1.1 + Math.sin(i * 2.4 + t * 2) * R * 0.015;
    if (i) g.quadraticCurveTo(Math.cos(mid) * out, Math.sin(mid) * out, Math.cos(a) * R, Math.sin(a) * R);
    else g.moveTo(R, 0);
  }
  g.fill();
  ellipse(g, 0, R * 0.52, R * 0.66, R * 0.42, belly);

  // Eyes follow the next candy, blink with the child and widen with raised eyebrows.
  const closed = asleep || face.blink > 0.55;
  for (const side of [-1, 1]) {
    const ex = side * R * 0.38, ey = -R * (0.38 + s.lift * 0.1);
    const big = 1 + s.lift * 0.22;
    if (closed || chew > 0.25) {
      g.strokeStyle = '#1d0b2e';
      g.lineWidth = R * 0.075;
      g.lineCap = 'round';
      g.beginPath();
      // Happy arcs while chewing, sleepy ones otherwise.
      if (chew > 0.25) g.arc(ex, ey + R * 0.07, R * 0.17, Math.PI * 1.15, Math.PI * 1.85);
      else g.arc(ex, ey - R * 0.05, R * 0.17, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
      continue;
    }
    ellipse(g, ex, ey, R * 0.29 * big, R * 0.31 * big, '#fff');
    const dx = look.x - (s.monsterX + ex), dy = look.y - (s.monsterY + ey);
    const d = Math.hypot(dx, dy) || 1;
    const px = ex + (dx / d) * R * 0.11, py = ey + (dy / d) * R * 0.11;
    ellipse(g, px, py, R * 0.15, R * 0.16, '#1d0b2e');
    ellipse(g, px - R * 0.05, py - R * 0.06, R * 0.05, R * 0.05, '#fff');
  }

  // Jaws follow the child's mouth; their centre is what bites.
  const open = asleep ? 0 : s.mouth;
  const my = MOUTH_DROP;
  const w = R * (0.55 + open * 0.25) * (1 - face.pucker * 0.4);
  const h = R * (0.05 + open * 0.6);
  if (open < 0.12) {
    g.strokeStyle = '#3a0a2a';
    g.lineWidth = R * 0.07;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-w, my - R * 0.06);
    g.quadraticCurveTo(0, my + R * (0.2 + face.smile * 0.25), w, my - R * 0.06);
    g.stroke();
    g.fillStyle = '#fff';
    for (const x of [-w * 0.45, w * 0.45]) {
      g.beginPath();
      g.moveTo(x - R * 0.08, my + R * 0.04);
      g.lineTo(x + R * 0.08, my + R * 0.04);
      g.lineTo(x, my + R * 0.2);
      g.fill();
    }
  } else {
    g.save();
    ellipse(g, 0, my, w, h, '#4a0b33');
    g.clip();
    ellipse(g, 0, my + h * 0.85, w * 0.65, h * 0.55, '#ff6b8f');
    g.fillStyle = '#fff';
    for (let i = -3; i <= 3; i++) {
      const x = (i / 3.5) * w;
      const edge = h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
      for (const dir of [-1, 1]) {
        g.beginPath();
        g.moveTo(x - w * 0.12, my + dir * (edge + R * 0.04));
        g.lineTo(x + w * 0.12, my + dir * (edge + R * 0.04));
        g.lineTo(x, my + dir * (edge - R * 0.13));
        g.fill();
      }
    }
    g.restore();
  }
  for (const side of [-1, 1]) {
    ellipse(g, side * R * 0.68, R * 0.02, R * 0.13 * (1 + chew), R * 0.08 * (1 + chew), 'rgba(255,90,140,0.55)');
  }
  g.restore();
}

export function drawText(g: G, en: string, es: string, y: number, size: number): void {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#2a0f45';
  for (const [text, dy, k, color] of [[en, 0, 1, '#fff'], [es, 1.05, 0.62, '#ffd23a']] as const) {
    g.font = `800 ${size * k}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    g.lineWidth = size * k * 0.22;
    g.fillStyle = color;
    g.strokeText(text, 0, y + size * dy);
    g.fillText(text, 0, y + size * dy);
  }
}
