import * as THREE from 'three';
import { fbm, smooth } from './noise';

export interface TerrainColors {
  low: number;
  mid: number;
  high: number;
  far: number;
}

/**
 * A fan-shaped heightfield centred on the camera: dense near the stage, coarse at the horizon.
 */
export function terrain(
  height: (x: number, z: number) => number,
  colors: TerrainColors,
  shade?: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const rings = 170, segs = 220;
  const spread = 1.35;
  const pos = new Float32Array((rings + 1) * (segs + 1) * 3);
  const uv = new Float32Array((rings + 1) * (segs + 1) * 2);
  const col = new Float32Array((rings + 1) * (segs + 1) * 3);
  const low = new THREE.Color(colors.low), mid = new THREE.Color(colors.mid);
  const high = new THREE.Color(colors.high), far = new THREE.Color(colors.far);
  const c = new THREE.Color();
  let i = 0;
  for (let r = 0; r <= rings; r++) {
    const d = 1.5 * Math.pow(160 / 1.5, r / rings);
    for (let s = 0; s <= segs; s++, i++) {
      const a = (s / segs - 0.5) * 2 * spread;
      const x = Math.sin(a) * d, z = 6 - Math.cos(a) * d;
      const y = height(x, z);
      pos.set([x, y, z], i * 3);
      uv.set([x / 3.5, -z / 3.5], i * 2);
      const patch = fbm(x * 0.16, z * 0.16, 55);
      const lift = smooth(-0.1, 1.3, y - height(x + 0.8, z + 1.6) + 0.35);
      c.copy(low).lerp(mid, smooth(0.3, 0.6, patch)).lerp(high, lift * 0.7);
      c.lerp(far, smooth(25, 80, d));
      c.multiplyScalar(0.82 + 0.36 * fbm(x * 0.9, z * 0.9, 19, 3));
      if (shade) c.multiplyScalar(shade(x, z));
      c.toArray(col, i * 3);
    }
  }
  const index = new Uint32Array(rings * segs * 6);
  let k = 0;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s, b = a + segs + 1;
      index.set([a, a + 1, b, a + 1, b + 1, b], k);
      k += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}
