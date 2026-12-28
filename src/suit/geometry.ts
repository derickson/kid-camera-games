/** Geometry helpers: lofted tubes with folds, placement, and per-material merging. */
import {
  BufferAttribute, BufferGeometry, Color, Euler, Group, Material, Matrix4, Mesh, Quaternion,
  TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Tint } from './materials';

export interface Ring {
  y: number;
  /** Half width (x) and half depth (z). */
  rx: number; rz: number;
  /** Depth offset of the ring centre. */
  z?: number;
  /** Superellipse exponent: 2 = ellipse, larger = boxier. */
  e?: number;
}

/**
 * Lofts a closed tube through elliptical rings. `wrinkle` modulates the radius so folds are
 * not perfectly round.
 */
export function loft(
  rings: Ring[], segments = 28, wrinkle = 0, capStart = false, capEnd = false,
): BufferGeometry {
  // Order top to bottom so that the winding below faces outward.
  const r = rings[0].y >= rings[rings.length - 1].y ? rings : [...rings].reverse();
  const cols = segments + 1;
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  r.forEach((ring, i) => {
    const e = ring.e ?? 2;
    for (let j = 0; j <= segments; j++) {
      // The seam sits at the back.
      const a = (j / segments) * Math.PI * 2 - Math.PI;
      const sin = Math.sin(a), cos = Math.cos(a);
      const w = 1 + wrinkle * (Math.sin(3 * a + i * 1.7) * 0.6 + Math.sin(5 * a - i * 2.9) * 0.4);
      const x = Math.sign(sin) * Math.abs(sin) ** (2 / e) * ring.rx * w;
      const z = Math.sign(cos) * Math.abs(cos) ** (2 / e) * ring.rz * w + (ring.z ?? 0);
      pos.push(x, ring.y, z);
      uv.push(j / segments, i / (r.length - 1));
    }
  });
  for (let i = 0; i < r.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Smooth across the seam.
  const n = g.getAttribute('normal');
  const v = new Vector3(), w = new Vector3();
  for (let i = 0; i < r.length; i++) {
    const a = i * cols, b = a + segments;
    v.fromBufferAttribute(n, a).add(w.fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  if (!capStart && !capEnd) return g;
  const parts = [g];
  const cap = (ring: Ring, row: number, up: boolean) => {
    const p: number[] = [0, ring.y, ring.z ?? 0], u: number[] = [0.5, 0.5], idx: number[] = [];
    for (let j = 0; j <= segments; j++) {
      const k = (row * cols + j) * 3;
      p.push(pos[k], pos[k + 1], pos[k + 2]);
      u.push(0.5, 0.5);
      if (j < segments) idx.push(0, up ? j + 1 : j + 2, up ? j + 2 : j + 1);
    }
    const c = new BufferGeometry();
    c.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    c.setAttribute('uv', new BufferAttribute(new Float32Array(u), 2));
    c.setIndex(idx);
    c.computeVertexNormals();
    parts.push(c);
  };
  // capStart closes the top, capEnd the bottom.
  if (capStart) cap(r[0], 0, true);
  if (capEnd) cap(r[r.length - 1], r.length - 1, false);
  return mergeGeometries(parts)!;
}

/** Rings for a run of bellows ridges between two heights. */
export function bellows(y0: number, y1: number, radius: number, depth: number, ridges: number, taper = 0): Ring[] {
  const out: Ring[] = [];
  const steps = ridges * 4;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = radius + taper * t + depth * (Math.abs(Math.sin(t * ridges * Math.PI)) ** 0.6 - 0.6);
    out.push({ y: y0 + (y1 - y0) * t, rx: r, rz: r });
  }
  return out;
}

const m = new Matrix4(), q = new Quaternion(), eu = new Euler(), p = new Vector3(), sc = new Vector3();

export function place(
  g: BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1,
): BufferGeometry {
  return g.applyMatrix4(m.compose(p.set(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), sc.set(sx, sy, sz)));
}

/** A flat-lying (XZ plane) elliptical ring at height y. */
export function band(rx: number, rz: number, tube: number, y: number, z = 0, segments = 36): BufferGeometry {
  const g = new TorusGeometry(1, 0.1, 8, segments);
  // Build with the true tube radius rather than scaling it with the ellipse.
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), yy = pos.getY(i);
    const len = Math.hypot(x, yy) || 1;
    const cx = x / len, cy = yy / len;
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    pos.setXYZ(i, cx * rx + nx * tube, cy * rz + ny * tube, nz * tube);
  }
  g.rotateX(Math.PI / 2);
  return g.translate(0, y, z);
}

/** Collects geometry per material and emits one mesh each. */
export class Builder {
  private parts = new Map<Material, BufferGeometry[]>();

  add(look: Material | Tint, ...geometries: BufferGeometry[]): this {
    const material = 'material' in look ? look.material : look;
    if ('material' in look) {
      const c = new Color(look.color);
      for (const g of geometries) {
        const count = g.getAttribute('position').count;
        const data = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new BufferAttribute(data, 3));
      }
    }
    let list = this.parts.get(material);
    if (!list) this.parts.set(material, (list = []));
    list.push(...geometries);
    return this;
  }

  build(target: Group, castShadow = true): void {
    for (const [material, list] of this.parts) {
      const flat = list.map((g) => {
        const f = g.index ? g.toNonIndexed() : g;
        if (f !== g) g.dispose();
        return f;
      });
      const merged = mergeGeometries(flat);
      if (!merged) throw new Error('suit: incompatible geometry attributes');
      for (const f of flat) f.dispose();
      const mesh = new Mesh(merged, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      target.add(mesh);
    }
    this.parts.clear();
  }
}
