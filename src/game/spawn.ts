/** Pure placement and touch maths for collectibles, in the screen plane (x, y). */

export const TOUCH_RADIUS = 0.2;
const SHOULDER_X = 0.28;
export const SHOULDER_Y = 1.4;
/** Closest an item may be to the suit's centre line while beside the body. */
const BODY_CLEAR = 0.5;
const MARGIN = 0.14;

export interface Bounds {
  halfW: number;
  minY: number;
  maxY: number;
}

/**
 * The area in which items are reachable and clearly visible at depth z, for a camera at
 * (0, camY, camZ) with vertical field of view `fovDeg` and view-axis slope dy per metre forward.
 */
export function visibleBounds(
  out: Bounds,
  fovDeg: number,
  aspect: number,
  camY: number,
  camZ: number,
  slope: number,
  z: number,
): Bounds {
  const depth = camZ - z;
  const half = Math.tan((fovDeg * Math.PI) / 360) * depth;
  const centre = camY + slope * depth;
  out.halfW = half * aspect;
  out.minY = Math.max(0.65, centre - half * 0.6);
  // Leave the top of the screen to the HUD.
  out.maxY = Math.min(2.3, centre + half * 0.74);
  return out;
}

export interface Point {
  x: number;
  y: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function place(out: Point, rootX: number, side: number, u: number, v: number, b: Bounds): boolean {
  const angle = lerp(-0.55, 1.45, v);
  const reach = lerp(0.42, 0.7, u);
  const limit = b.halfW - MARGIN;
  out.y = Math.max(b.minY, Math.min(b.maxY, SHOULDER_Y + Math.sin(angle) * reach));
  // Above the helmet an item may sit closer to the centre line.
  const clear = out.y > 1.98 ? 0.3 : BODY_CLEAR;
  const x = rootX + side * Math.max(clear, SHOULDER_X + Math.cos(angle) * reach);
  out.x = Math.max(-limit, Math.min(limit, x));
  return side * (out.x - rootX) >= clear - 1e-9;
}

/**
 * A spot within arm's reach of the suit standing at rootX. side +1 = screen right.
 * u and v are random numbers in 0..1. Flips side when the screen edge leaves no room.
 */
export function spawnPosition(out: Point, rootX: number, side: number, u: number, v: number, b: Bounds): Point {
  if (place(out, rootX, side, u, v, b)) return out;
  if (place(out, rootX, -side, u, v, b)) return out;
  place(out, rootX, rootX > 0 ? -1 : 1, u, v, b);
  return out;
}

export function isTouching(ix: number, iy: number, hx: number, hy: number, radius = TOUCH_RADIUS): boolean {
  const dx = ix - hx, dy = iy - hy;
  return dx * dx + dy * dy <= radius * radius;
}
