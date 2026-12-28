/** Deterministic noise and terrain height functions. No three.js, no DOM. */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hash(x: number, y: number, z: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise in 0..1. `period` makes x/y/z tile. */
export function noise3(x: number, y: number, z: number, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const wrap = (n: number) => (period ? ((n % period) + period) % period : n);
  const x0 = wrap(xi), x1 = wrap(xi + 1), y0 = wrap(yi), y1 = wrap(yi + 1), z0 = wrap(zi), z1 = wrap(zi + 1);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(x0, y0, z0), hash(x1, y0, z0), u), l(hash(x0, y1, z0), hash(x1, y1, z0), u), v),
    l(l(hash(x0, y0, z1), hash(x1, y0, z1), u), l(hash(x0, y1, z1), hash(x1, y1, z1), u), v),
    w,
  );
}

export function fbm(x: number, y: number, z = 0, octaves = 4, period = 0): number {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f, y * f, z * f, period * f);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

/** 0 around the spot where the suit stands, 1 further out. */
function awayFromStage(x: number, z: number): number {
  return smooth(2.4, 8, Math.hypot(x * 0.8, z));
}

interface Dune {
  ax: number; az: number; bx: number; bz: number;
  /** Height and horizontal width of the gentle face. */
  h: number; w: number;
}

const DUNES: readonly Dune[] = [
  // Two low drifts framing the foreground, then taller ones toward the horizon.
  { ax: -6.5, az: 0.5, bx: -1.6, bz: -9, h: 0.5, w: 2.8 },
  { ax: 7, az: -1, bx: 1.6, bz: -12, h: 0.6, w: 3.2 },
  { ax: -13, az: -4, bx: -1.5, bz: -23, h: 1.25, w: 6 },
  { ax: 15, az: -9, bx: 2, bz: -30, h: 1.5, w: 7 },
  { ax: -2, az: -31, bx: 24, bz: -47, h: 2.4, w: 10 },
  { ax: -34, az: -30, bx: -5, bz: -55, h: 3, w: 12 },
];

const sample = { height: 0, shade: 1 };

/** Sharp-crested dunes: a long sunlit face on the left, a steep shaded slip face on the right. */
export function marsDunes(x: number, z: number): { height: number; shade: number } {
  sample.height = 0;
  sample.shade = 1;
  for (const d of DUNES) {
    const dx = d.bx - d.ax, dz = d.bz - d.az;
    const len = Math.hypot(dx, dz);
    const t = ((x - d.ax) * dx + (z - d.az) * dz) / (len * len);
    if (t <= 0 || t >= 1) continue;
    // Signed distance from a gently snaking crest; positive is screen right.
    let s = ((x - d.ax) * -dz + (z - d.az) * dx) / len - Math.sin(t * 7 + d.h) * d.w * 0.16;
    const taper = Math.pow(Math.sin(t * Math.PI), 0.7);
    const width = (s < 0 ? d.w : d.w * 0.38) * (0.35 + 0.65 * taper);
    s = Math.abs(s) / width * (s < 0 ? -1 : 1);
    if (Math.abs(s) >= 1) continue;
    const y = d.h * taper * Math.pow(1 - Math.abs(s), s < 0 ? 1.7 : 1.3);
    if (y <= sample.height) continue;
    sample.height = y;
    const near = (1 - Math.abs(s)) * taper;
    sample.shade = s < 0 ? 1 + 0.5 * near * near : 1 - 0.55 * smooth(0, 0.25, near);
  }
  return sample;
}

export function marsHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const phase = (x * 0.42 + z * 0.9) * 0.16 + fbm(x * 0.05, z * 0.05, 3) * 3.2;
  const t = phase - Math.floor(phase);
  const crest = t < 0.78 ? Math.pow(t / 0.78, 1.7) : 1 - smooth(0, 1, (t - 0.78) / 0.22);
  const dunes = crest * (0.18 + smooth(6, 30, d) * 0.55) - 0.1 + marsDunes(x, z).height;
  const ridge = 1 - Math.abs(fbm(x * 0.028, z * 0.028, 11, 5) * 2 - 1);
  // Keep a valley down the middle so the sky opens up behind the helmet.
  const valley = 0.45 + 0.55 * smooth(4, 30, Math.abs(x + 3));
  const hills = smooth(28, 75, d) * Math.pow(ridge, 3) * 12 * valley;
  const rough = (fbm(x * 0.6, z * 0.6, 5) - 0.5) * 0.12;
  return awayFromStage(x, z) * (dunes + rough) + hills;
}

export interface Crater {
  x: number;
  z: number;
  r: number;
  depth: number;
}

export function makeCraters(): Crater[] {
  const rnd = mulberry32(42);
  const list: Crater[] = [
    { x: -6.5, z: -9, r: 3.2, depth: 0.55 },
    { x: 5, z: -17, r: 4.5, depth: 0.8 },
    { x: -3, z: -34, r: 9, depth: 1.5 },
    { x: 2.9, z: -3.4, r: 1.1, depth: 0.16 },
  ];
  for (let i = 0; i < 90; i++) {
    const a = (rnd() - 0.5) * 2.2;
    const d = 6 + Math.pow(rnd(), 1.6) * 60;
    const r = 0.3 + Math.pow(rnd(), 3) * 3;
    list.push({ x: Math.sin(a) * d, z: 4 - Math.cos(a) * d, r, depth: r * 0.17 });
  }
  return list;
}

const CRATERS = makeCraters();

export function moonHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  let h = (fbm(x * 0.09, z * 0.09, 21) - 0.5) * 1.4 + (fbm(x * 0.7, z * 0.7, 8) - 0.5) * 0.1;
  for (const c of CRATERS) {
    const dx = x - c.x, dz = z - c.z;
    const q2 = (dx * dx + dz * dz) / (c.r * c.r);
    if (q2 > 4) continue;
    const q = Math.sqrt(q2);
    if (q < 1) h -= c.depth * (1 - q2);
    h += c.depth * 0.55 * Math.exp(-((q - 1) * (q - 1)) / 0.07);
  }
  const ridge = 1 - Math.abs(fbm(x * 0.022, z * 0.022, 31, 5) * 2 - 1);
  const valley = 0.35 + 0.65 * smooth(5, 35, Math.abs(x));
  return awayFromStage(x, z) * h + smooth(40, 95, d) * Math.pow(ridge, 3) * 11 * valley;
}
