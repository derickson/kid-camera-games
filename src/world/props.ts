import * as THREE from 'three';
import { merge, part, strut } from './geo';
import { fbm, mulberry32 } from './noise';

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);
const dome = (r: number) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);

export function roverGeometry(): THREE.BufferGeometry {
  const white = 0xe9e4da, dark = 0x2c2a2a, gold = 0xd99a3d;
  const parts = [
    part(box(2.0, 0.45, 1.2), white, 0, 0.85, 0),
    part(box(1.7, 0.08, 1.35), 0x20356e, -0.15, 1.13, 0),
    part(box(0.5, 0.3, 0.9), gold, 0.9, 0.72, 0),
    strut([0.7, 1.05, 0.2], [0.8, 2.0, 0.2], 0.06, white),
    part(box(0.45, 0.26, 0.34), white, 0.82, 2.1, 0.2),
    part(cyl(0.08, 0.08, 0.06), dark, 0.82, 2.1, 0.39, Math.PI / 2),
    part(cyl(0.36, 0.1, 0.12), 0xcfc9bd, -0.75, 1.62, 0.1, 0.8),
    strut([-0.75, 1.1, 0], [-0.75, 1.6, 0.1], 0.04, dark),
    strut([1.05, 0.8, 0.45], [1.75, 0.45, 0.55], 0.05, dark),
    part(box(0.2, 0.2, 0.2), gold, 1.78, 0.42, 0.56),
  ];
  for (const x of [-0.95, 0, 0.95]) {
    for (const z of [-0.78, 0.78]) {
      parts.push(part(cyl(0.34, 0.34, 0.28, 12), dark, x, 0.34, z, Math.PI / 2));
      parts.push(part(cyl(0.14, 0.14, 0.3, 8), 0x8b857d, x, 0.34, z, Math.PI / 2));
      parts.push(strut([x, 0.36, z * 0.85], [x * 0.55, 0.85, z * 0.7], 0.05, 0x9b958c));
    }
  }
  return merge(parts);
}

export function habitatGeometry(): THREE.BufferGeometry {
  const white = 0xe6e0d6, trim = 0xc8562f, lamp = 0xffe9a8;
  const parts = [
    part(dome(2.6), white, 0, 0.5, 0),
    part(cyl(2.65, 2.75, 0.55, 24), 0xbcb3a8, 0, 0.27, 0),
    part(cyl(2.68, 2.68, 0.14, 24), trim, 0, 0.55, 0),
    part(cyl(0.7, 0.7, 2.4, 14), white, 3.1, 0.75, 0, 0, 0, Math.PI / 2),
    part(dome(1.5), white, 5.2, 0.4, 0),
    part(cyl(1.55, 1.6, 0.45, 20), 0xbcb3a8, 5.2, 0.22, 0),
    part(box(0.7, 1.05, 0.15), 0x3c3a3c, -0.3, 0.55, 2.68),
    strut([-1.2, 2.6, 0], [-1.2, 5.0, 0], 0.05, 0x99928a),
    part(cyl(0.6, 0.12, 0.2), white, -1.2, 4.6, 0.1, 1.1),
    part(new THREE.SphereGeometry(0.1, 8, 6), 0xff5030, -1.2, 5.05, 0),
  ];
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.42 + 0.35;
    parts.push(part(box(0.38, 0.3, 0.1), lamp, Math.sin(a) * 2.45, 1.25, Math.cos(a) * 2.45, -0.3, a, 0));
  }
  return merge(parts);
}

export function landerGeometry(): THREE.BufferGeometry {
  const gold = 0xd9a93a, silver = 0xc9cbd2, dark = 0x34363d;
  const parts = [
    part(cyl(1.15, 1.15, 0.9, 8), gold, 0, 1.25, 0),
    part(cyl(1.2, 1.2, 0.08, 8), dark, 0, 1.72, 0),
    part(new THREE.IcosahedronGeometry(0.95, 0), silver, 0, 2.5, 0),
    part(box(0.45, 0.4, 0.1), 0x8fd0ff, 0, 2.6, 0.86),
    part(cyl(0.45, 0.65, 0.5, 12), dark, 0, 0.55, 0),
    strut([0.4, 3.2, 0], [0.7, 4.0, 0], 0.04, silver),
    part(cyl(0.45, 0.08, 0.16), silver, 0.75, 4.05, 0, 0, 0, -0.6),
  ];
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const s = Math.sin(a), c = Math.cos(a);
    parts.push(strut([s * 1.0, 1.55, c * 1.0], [s * 1.85, 0.12, c * 1.85], 0.07, silver));
    parts.push(strut([s * 0.9, 0.85, c * 0.9], [s * 1.6, 0.55, c * 1.6], 0.05, gold));
    parts.push(part(cyl(0.28, 0.34, 0.12, 10), gold, s * 1.9, 0.07, c * 1.9));
  }
  return merge(parts);
}

/** A lumpy unit rock. */
export function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.45 + fbm(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7, 3) * 1.15;
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y * 0.68, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function scatterRocks(
  height: (x: number, z: number) => number,
  seed: number,
  count: number,
  hex: number,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    rockGeometry(seed),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
    count,
  );
  const rnd = mulberry32(seed);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    let x: number, z: number, s: number;
    if (i < 26) {
      // Foreground pebbles framing the stage, never under the astronaut's feet.
      x = (rnd() < 0.5 ? -1 : 1) * (1.1 + rnd() * 2.4);
      z = 0.9 - rnd() * 4.5;
      s = 0.02 + Math.pow(rnd(), 3) * 0.11;
    } else {
      const a = (rnd() - 0.5) * 1.9;
      const d = 9 + Math.pow(rnd(), 1.7) * 48;
      x = Math.sin(a) * d;
      z = 4 - Math.cos(a) * d;
      s = 0.05 + Math.pow(rnd(), 5) * 0.6;
      if (Math.abs(x) < 2.5 && z > -5) x += x < 0 ? -2.5 : 2.5;
    }
    o.position.set(x, height(x, z) + s * 0.18, z);
    o.rotation.set((rnd() - 0.5) * 0.4, rnd() * 6.3, (rnd() - 0.5) * 0.4);
    o.scale.set(s * (0.8 + rnd() * 0.6), s * (0.6 + rnd() * 0.6), s);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, c.setHex(hex).multiplyScalar(0.7 + rnd() * 0.55));
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Drifting motes; all motion happens in the vertex shader. */
export function dustPoints(hex: number, size: number, opacity: number, count: number, drift: number) {
  const rnd = mulberry32(77);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * 14;
    pos[i * 3 + 1] = Math.pow(rnd(), 1.6) * 3.2;
    pos[i * 3 + 2] = 1.5 - rnd() * 10;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uniforms = { uTime: { value: 0 }, uScale: { value: 500 } };
  const c = new THREE.Color(hex).convertLinearToSRGB();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uColor: { value: new THREE.Vector3(c.r, c.g, c.b) },
      uSize: { value: size },
      uOpacity: { value: opacity },
      uDrift: { value: drift },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale, uSize, uDrift;
      varying float vA;
      void main() {
        vec3 p = position;
        float k = fract(p.x * 7.31 + p.z * 3.17);
        p.x = mod(p.x + uTime * uDrift * (0.5 + k) + 7.0, 14.0) - 7.0;
        p.y += sin(uTime * (0.3 + k) + k * 40.0) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(14.0, uSize * (0.4 + k) * uScale / -mv.z);
        vA = smoothstep(1.0, 3.0, -mv.z) * (0.4 + 0.6 * k);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(uColor, (1.0 - smoothstep(0.2, 1.0, r)) * vA * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  return points;
}
