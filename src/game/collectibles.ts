import * as THREE from 'three';
import { merge, part, strut } from '../world/geo';
import { glowTexture } from '../world/textures';
import { rockGeometry } from '../world/props';
import type { WorldId } from '../types';

export interface Kind {
  geometry: THREE.BufferGeometry;
  /** Halo and sparkle colour. */
  glow: number;
  /** How much the item lights itself. */
  emissive: number;
}

function crystal(): THREE.BufferGeometry {
  const shard = (h: number, r: number, hex: number, x: number, y: number, rz: number) => {
    const g = new THREE.OctahedronGeometry(r);
    g.scale(1, h / r, 1);
    return part(g, hex, x, y, 0, 0, 0.4, rz);
  };
  return merge([
    shard(0.15, 0.062, 0x7ffff2, 0, 0.02, 0),
    shard(0.09, 0.042, 0x38d6ff, -0.07, -0.04, 0.6),
    shard(0.08, 0.038, 0xb8fff8, 0.068, -0.045, -0.65),
  ]);
}

function sample(): THREE.BufferGeometry {
  const rock = rockGeometry(8);
  rock.scale(0.09, 0.11, 0.09);
  const parts = [part(rock, 0xc4542c)];
  for (const [x, y, z, s] of [[0.04, 0.05, 0.06, 0.03], [-0.06, -0.01, 0.055, 0.022], [0.05, -0.04, 0.055, 0.018]]) {
    parts.push(part(new THREE.OctahedronGeometry(s), 0xffe27a, x, y, z, 0.5, 0.3, 0.2));
  }
  return merge(parts);
}

function star(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.066 : 0.14;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 2,
  });
  g.translate(0, 0, -0.015);
  return merge([part(g, 0xffd23a)]);
}

function moonRock(): THREE.BufferGeometry {
  const rock = rockGeometry(15);
  rock.scale(0.1, 0.125, 0.1);
  const parts = [part(rock, 0xd9d6e8)];
  for (const [x, y, z, s] of [[0.06, 0.06, 0.05, 0.028], [-0.07, -0.03, 0.05, 0.02]]) {
    parts.push(part(new THREE.OctahedronGeometry(s), 0x8fd2ff, x, y, z, 0.3, 0.6, 0.1));
  }
  return merge(parts);
}

function satellite(): THREE.BufferGeometry {
  const parts = [
    part(new THREE.BoxGeometry(0.09, 0.11, 0.09), 0xffc94a),
    part(new THREE.CylinderGeometry(0.05, 0.01, 0.025, 16), 0xf4f6fa, 0, 0.085, 0.01, 0.4),
    strut([0, 0.055, 0], [0, 0.085, 0.01], 0.006, 0xf4f6fa),
  ];
  for (const s of [-1, 1]) {
    parts.push(strut([0, 0, 0], [s * 0.08, 0, 0], 0.007, 0xf4f6fa));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.075, 0.008), 0x2f6bff, s * 0.13, 0, 0));
    parts.push(part(new THREE.BoxGeometry(0.008, 0.08, 0.012), 0xf4f6fa, s * 0.13, 0, 0));
  }
  return merge(parts);
}

function wrench(): THREE.BufferGeometry {
  return merge([
    part(new THREE.BoxGeometry(0.038, 0.17, 0.028), 0xff8a2a),
    part(new THREE.TorusGeometry(0.043, 0.019, 8, 16, Math.PI * 1.5), 0xe4eaf2, 0, 0.12, 0, 0, 0, Math.PI * 0.75),
    part(new THREE.TorusGeometry(0.028, 0.015, 8, 16), 0xe4eaf2, 0, -0.11, 0),
  ]);
}

export function createKinds(): Record<WorldId, [Kind, Kind]> {
  return {
    mars: [
      { geometry: crystal(), glow: 0x66ffee, emissive: 0.75 },
      { geometry: sample(), glow: 0xffd24a, emissive: 0.4 },
    ],
    moon: [
      { geometry: star(), glow: 0xffd84a, emissive: 0.75 },
      { geometry: moonRock(), glow: 0x8fc8ff, emissive: 0.4 },
    ],
    orbit: [
      { geometry: satellite(), glow: 0x6fe8ff, emissive: 0.5 },
      { geometry: wrench(), glow: 0xffae4a, emissive: 0.5 },
    ],
  };
}

export interface Item {
  group: THREE.Group;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  halo: THREE.Sprite;
  ring: THREE.Sprite;
  active: boolean;
  age: number;
  baseX: number;
  baseY: number;
  phase: number;
  glow: number;
}

function ringTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.setLineDash([22, 18]);
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

export function createItems(count: number): Item[] {
  const glow = glowTexture();
  const ringMap = ringTexture();
  return Array.from({ length: count }, () => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15, flatShading: true, fog: false }),
    );
    // Vertex colour drives the emissive too, so each part glows in its own hue.
    mesh.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;',
      );
    };
    mesh.material.emissive.setHex(0xffffff);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, opacity: 0.8, fog: false }),
    );
    halo.renderOrder = 2;
    mesh.renderOrder = 3;
    mesh.material.transparent = true;
    const ring = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: ringMap, transparent: true, depthWrite: false, depthTest: false, fog: false }),
    );
    ring.renderOrder = 4;
    group.add(halo, mesh, ring);
    group.visible = false;
    return { group, mesh, halo, ring, active: false, age: 0, baseX: 0, baseY: 0, phase: 0, glow: 0xffffff };
  });
}
