/** Procedural 2D art for the prehistoric valley, in world units (see logic.ts). */
import { dinoX, GROUND_Y, NECK_Y, type State, type Tree } from './logic';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
/** Sky top, horizon, far hills, near hills. */
const TIMES = [
  ['#4fb4ee', '#d8f3ff', '#8fa6c9', '#6f9f7a'],
  ['#6a4a9c', '#ffb37a', '#8a6590', '#5d7360'],
  ['#14204a', '#6a6fb0', '#47507f', '#33564f'],
];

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

/** Calls draw for each repeat of a scrolling layer that could be on screen. */
function repeat(halfW: number, travel: number, spacing: number, draw: (x: number, i: number) => void): void {
  const first = Math.floor((travel - halfW) / spacing) - 1;
  for (let i = first; i * spacing - travel < halfW + spacing; i++) draw(i * spacing - travel, i);
}

const rnd = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export function drawBackdrop(g: G, s: State, halfW: number, top: number, t: number): void {
  const [sky, horizon, far, near] = TIMES[s.round % TIMES.length];
  const air = g.createLinearGradient(0, top, 0, GROUND_Y);
  air.addColorStop(0, sky);
  air.addColorStop(1, horizon);
  g.fillStyle = air;
  g.fillRect(-halfW, top, halfW * 2, GROUND_Y - top);
  const sun = s.round % 3 === 2 ? '#f4f1ff' : '#fff3a8';
  g.globalAlpha = 0.3;
  ellipse(g, halfW - 0.2, 0.17, 0.11, 0.11, sun);
  g.globalAlpha = 1;
  ellipse(g, halfW - 0.2, 0.17, 0.065, 0.065, sun);

  repeat(halfW, s.travel * 0.04 + t * 0.008, 0.55, (x, i) => {
    const y = 0.08 + rnd(i) * 0.2;
    for (const [dx, dy, r] of [[0, 0, 0.05], [0.055, 0.008, 0.038], [-0.055, 0.012, 0.033]]) {
      ellipse(g, x + dx, y + dy, r, r * 0.7, 'rgba(255,255,255,0.55)');
    }
  });

  // Volcanoes, with glowing craters, lava streaks and drifting smoke.
  repeat(halfW, s.travel * 0.07, 1.25, (x, i) => {
    const h = 0.36 + rnd(i + 3) * 0.14;
    const peak = GROUND_Y - 0.14 - h;
    for (let p = 0; p < 6; p++) {
      const age = (t * 0.11 + p / 6 + rnd(i)) % 1;
      ellipse(g, x + age * 0.16 + Math.sin(age * 9 + p) * 0.015, peak - age * 0.24, 0.025 + age * 0.06, 0.02 + age * 0.045,
        `rgba(120,110,125,${0.55 * (1 - age)})`);
    }
    poly(g, '#7a5266', [x - h * 1.15, GROUND_Y, x - 0.06, peak, x + 0.06, peak, x + h * 1.15, GROUND_Y]);
    ellipse(g, x, peak, 0.06, 0.016, '#ff6a2a');
    poly(g, '#ff8c2e', [x - 0.05, peak, x + 0.05, peak, x + 0.028, peak + 0.11, x + 0.012, peak + 0.035, x - 0.014, peak + 0.17, x - 0.028, peak + 0.03]);
    ellipse(g, x, peak, 0.03, 0.009, '#ffd23a');
  });

  repeat(halfW, s.travel * 0.18, 0.46, (x, i) => {
    const h = 0.18 + rnd(i) * 0.16;
    poly(g, far, [x - 0.4, GROUND_Y, x, GROUND_Y - h - 0.08, x + 0.4, GROUND_Y]);
  });
  repeat(halfW, s.travel * 0.35, 0.34, (x, i) => ellipse(g, x, GROUND_Y + 0.02, 0.3, 0.12 + rnd(i) * 0.09, near));
  // Distant palms.
  repeat(halfW, s.travel * 0.55, 0.29, (x, i) => {
    const h = 0.14 + rnd(i + 9) * 0.1;
    const y = GROUND_Y - 0.06 - h;
    g.fillStyle = '#4c6a58';
    g.fillRect(x - 0.008, y, 0.016, h + 0.06);
    for (const a of [-2.7, -2.1, -1.5, -0.9, -0.4]) {
      ellipse(g, x + Math.cos(a) * 0.045, y + Math.sin(a) * 0.035 + 0.01, 0.055, 0.014, '#4c6a58', a);
    }
  });
}

export function drawGround(g: G, s: State, halfW: number, bottom: number): void {
  g.fillStyle = '#7cbd4f';
  g.fillRect(-halfW, GROUND_Y, halfW * 2, bottom - GROUND_Y);
  g.fillStyle = '#b98a55';
  g.fillRect(-halfW, GROUND_Y + 0.035, halfW * 2, bottom - GROUND_Y);
  repeat(halfW, s.travel, 0.11, (x, i) =>
    ellipse(g, x, GROUND_Y + 0.06 + rnd(i) * 0.08, 0.012 + rnd(i + 1) * 0.012, 0.008, '#8f6438'));
}

/** Ferns sweeping past in front of the dinosaur. */
export function drawForeground(g: G, s: State, halfW: number, bottom: number): void {
  repeat(halfW, s.travel * 1.7, 0.52, (x, i) => {
    const y = Math.min(bottom, GROUND_Y + 0.13);
    for (let k = -3; k <= 3; k++) {
      const a = -Math.PI / 2 + k * 0.36;
      const len = 0.05 + rnd(i + k) * 0.035;
      ellipse(g, x + Math.cos(a) * len * 0.7, y + Math.sin(a) * len * 0.7, len, 0.011, k % 2 ? '#2f7d3a' : '#3d9646', a);
    }
  });
}

export function drawTree(g: G, tree: Tree, t: number): void {
  const x = tree.x;
  poly(g, '#8a5a36', [x - 0.04, GROUND_Y + 0.01, x - 0.018, 0.2, x + 0.018, 0.2, x + 0.04, GROUND_Y + 0.01]);
  g.strokeStyle = 'rgba(60,35,20,0.4)';
  g.lineWidth = 0.006;
  for (let y = 0.3; y < GROUND_Y; y += 0.07) {
    g.beginPath();
    g.moveTo(x - 0.03, y);
    g.quadraticCurveTo(x, y + 0.025, x + 0.03, y);
    g.stroke();
  }
  // Branches reach out to every fruit.
  g.strokeStyle = '#8a5a36';
  g.lineWidth = 0.014;
  g.lineCap = 'round';
  for (const f of tree.fruit) {
    g.beginPath();
    g.moveTo(x, Math.max(0.2, f.y - 0.02));
    g.quadraticCurveTo(x + f.dx * 0.5, f.y - 0.09, x + f.dx, f.y - 0.04);
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    ellipse(g, x + Math.cos(a) * 0.1, 0.13 + Math.sin(a) * 0.05 + rnd(tree.seed + i) * 0.02, 0.085, 0.055, i % 2 ? '#3f9e4a' : '#52b455');
  }
  ellipse(g, x, 0.12, 0.13, 0.08, '#4aab50');

  for (const f of tree.fruit) {
    if (f.eaten) continue;
    const fx = x + f.dx, fy = f.y + Math.sin(t * 2 + f.dx * 30) * 0.004;
    ellipse(g, fx, fy, 0.06, 0.06, 'rgba(255,255,220,0.35)');
    if (f.kind === 0) {
      ellipse(g, fx, fy, 0.04, 0.038, '#e8333c');
    } else if (f.kind === 1) {
      ellipse(g, fx, fy, 0.038, 0.04, '#ff9a1f');
    } else if (f.kind === 2) {
      // Banana.
      g.strokeStyle = '#ffdc2e';
      g.lineWidth = 0.028;
      g.beginPath();
      g.arc(fx - 0.01, fy - 0.025, 0.045, 0.2, 2.1);
      g.stroke();
    } else {
      for (const [dx, dy] of [[-0.02, -0.012], [0.02, -0.012], [0, -0.015], [-0.01, 0.015], [0.012, 0.014], [0, 0.038]]) {
        ellipse(g, fx + dx, fy + dy, 0.019, 0.019, '#8e3fd0');
      }
    }
    ellipse(g, fx - 0.013, fy - 0.013, 0.009, 0.007, 'rgba(255,255,255,0.8)');
    ellipse(g, fx + 0.012, fy - 0.042, 0.022, 0.01, '#2f7d3a', -0.5);
  }
}

export function drawDino(g: G, s: State, halfW: number, t: number, chew: number): void {
  const x = dinoX(halfW);
  const walking = s.phase !== 'waiting';
  const gait = s.travel * 34;
  const bob = walking ? Math.abs(Math.sin(gait)) * 0.008 : Math.sin(t * 1.5) * 0.004;
  const skin = '#3fbf9f', dark = '#279079', belly = '#c9f2c4';
  const y = 0.69 + bob;

  const leg = (dx: number, phase: number, color: string) => {
    const swing = walking ? Math.sin(gait + phase) : 0;
    const lift = walking ? Math.max(0, Math.cos(gait + phase)) * 0.025 : 0;
    g.strokeStyle = color;
    g.lineWidth = 0.075;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x + dx, y + 0.03);
    g.lineTo(x + dx + swing * 0.035, GROUND_Y - 0.02 - lift);
    g.stroke();
    for (const toe of [-0.018, 0.008, 0.032]) ellipse(g, x + dx + swing * 0.035 + toe, GROUND_Y + 0.008 - lift, 0.01, 0.012, '#f4ecd0');
  };
  leg(-0.09, Math.PI, dark);
  leg(0.1, 0, dark);

  // Tail.
  const sway = Math.sin(t * 2.2) * 0.02;
  g.fillStyle = skin;
  g.beginPath();
  g.moveTo(x - 0.1, y - 0.075);
  g.quadraticCurveTo(x - 0.27, y - 0.06, x - 0.4, y + 0.02 + sway);
  g.quadraticCurveTo(x - 0.25, y + 0.05, x - 0.08, y + 0.07);
  g.fill();

  ellipse(g, x, y, 0.18, 0.115, skin);
  ellipse(g, x + 0.015, y + 0.055, 0.135, 0.055, belly);
  for (const [dx, dy, r] of [[-0.09, -0.04, 0.024], [-0.02, -0.075, 0.018], [0.05, -0.035, 0.02], [-0.04, 0, 0.014]]) {
    ellipse(g, x + dx, y + dy, r, r * 0.8, dark);
  }
  leg(-0.12, 0, skin);
  leg(0.07, Math.PI, skin);

  // Neck: a tapering curve from the shoulders through the child's elbow to the hand.
  const bx = x + 0.11, by = NECK_Y + 0.025 + bob;
  const cx = 2 * s.elbowX - (bx + s.headX) / 2, cy = 2 * s.elbowY - (by + s.headY) / 2;
  // Damp the control point so a sharp elbow bends the neck without kinking it.
  const mx = (cx + (bx + s.headX) / 2) / 2, my = (cy + (by + s.headY) / 2) / 2;
  for (const [grow, color, shift] of [[0.008, dark, 0], [0, skin, 0], [-0.022, belly, 0.014]] as const) {
    for (let i = 0; i <= 36; i++) {
      const k = i / 36, j = 1 - k;
      const r = 0.062 - k * 0.03 + grow;
      ellipse(g, j * j * bx + 2 * j * k * mx + k * k * s.headX + shift, j * j * by + 2 * j * k * my + k * k * s.headY + shift * 0.5, r, r, color);
    }
  }

  // Head, tipped along the neck, with a jaw that chomps.
  const tilt = Math.max(-1, Math.min(0.6, Math.atan2(s.headY - my, Math.max(0.05, s.headX - mx)) * 0.6));
  const open = chew > 0 ? Math.abs(Math.sin(chew * 16)) * 0.5 : 0.28 + Math.sin(t * 2) * 0.04;
  g.save();
  g.translate(s.headX, s.headY);
  g.rotate(tilt);
  g.save();
  g.rotate(open);
  ellipse(g, 0.045, 0.018, 0.058, 0.022, dark);
  g.restore();
  if (open > 0.1) poly(g, '#a8324e', [0, 0, 0.095, 0.006, 0.085, 0.012 + Math.sin(open) * 0.09]);
  ellipse(g, 0.012, -0.018, 0.06, 0.046, skin);
  ellipse(g, 0.058, -0.008, 0.05, 0.03, skin);
  for (const tx of [0.035, 0.062, 0.089]) poly(g, '#fff', [tx - 0.009, 0.015, tx + 0.009, 0.015, tx, 0.032]);
  ellipse(g, 0.092, -0.018, 0.006, 0.006, dark);
  if (!walking) {
    g.strokeStyle = '#123';
    g.lineWidth = 0.007;
    g.beginPath();
    g.arc(0.012, -0.036, 0.016, 0.3, 2.8);
    g.stroke();
  } else {
    ellipse(g, 0.012, -0.033, 0.023, 0.025, '#fff');
    ellipse(g, 0.019, -0.033, 0.012, 0.014, '#10243a');
    ellipse(g, 0.015, -0.039, 0.005, 0.005, '#fff');
  }
  ellipse(g, 0.03, -0.001, 0.013, 0.008, 'rgba(255,110,140,0.55)');
  g.restore();
}
