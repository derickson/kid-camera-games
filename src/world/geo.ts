import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const color = new THREE.Color();
const matrix = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const euler = new THREE.Euler();

/** Returns a transformed, flat-coloured, non-indexed copy ready for merging (consumes `g`). */
export function part(
  g: THREE.BufferGeometry,
  hex: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  matrix.compose(new THREE.Vector3(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  out.applyMatrix4(matrix);
  color.setHex(hex);
  const n = out.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** Cylinder from a to b. */
export function strut(a: [number, number, number], b: [number, number, number], r: number, hex: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(r, r, dir.length(), 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = va.add(vb).multiplyScalar(0.5);
  return part(g, hex, mid.x, mid.y, mid.z);
}
