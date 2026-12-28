import * as THREE from 'three';
import { merge, part, strut } from './geo';
import { deckTexture, solarTexture } from './textures';

const HALF_W = 1.85, BACK = -1.7, FRONT = 2.6, CUT = 0.7;

export function createStation(metal: THREE.Material) {
  const group = new THREE.Group();

  // Deck: a chamfered plate whose top face is exactly y = 0. Shape y maps to world -z.
  const shape = new THREE.Shape();
  const outline: [number, number][] = [
    [-HALF_W, -FRONT], [HALF_W, -FRONT], [HALF_W, -BACK - CUT], [HALF_W - CUT, -BACK],
    [-HALF_W + CUT, -BACK], [-HALF_W, -BACK - CUT],
  ];
  outline.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const deckMap = deckTexture();
  deckMap.repeat.set(0.55, 0.55);
  const top = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ map: deckMap, roughness: 0.55, metalness: 0.35 }),
  );
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  group.add(top);

  const parts: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  const edge: [number, number][] = outline.map(([x, y]) => [x, -y]);
  for (let i = 1; i < edge.length; i++) {
    const [ax, az] = edge[i], [bx, bz] = edge[(i + 1) % edge.length];
    if (az === FRONT && bz === FRONT) continue;
    parts.push(strut([ax, -0.09, az], [bx, -0.09, bz], 0.09, 0xaeb6c4));
    lights.push(strut([ax, 0.012, az], [bx, 0.012, bz], 0.018, 0x6ff5e0));
    // Guard rail.
    parts.push(strut([ax, 0.42, az], [bx, 0.42, bz], 0.022, 0xe8ecf2));
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.7);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      parts.push(strut([x, 0, z], [x, 0.42, z], 0.018, 0xc3cad6));
      lights.push(part(new THREE.SphereGeometry(0.032, 8, 6), 0x9ffff0, x, 0.45, z));
    }
  }
  // Under-structure.
  for (const x of [-1.2, 1.2]) {
    parts.push(strut([x, -0.1, BACK + 0.2], [x * 0.3, -1.6, 0.8], 0.08, 0x6d7482));
    parts.push(strut([x, -0.1, FRONT - 0.5], [x * 0.3, -1.6, 0.8], 0.08, 0x6d7482));
  }
  const structure = new THREE.Mesh(merge(parts), metal);
  structure.castShadow = true;
  structure.receiveShadow = true;
  group.add(structure);
  group.add(new THREE.Mesh(merge(lights), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));

  // Distant modules and trusses, repositioned per aspect ratio by the stage.
  const modules: THREE.BufferGeometry[] = [];
  const cyl = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 20);
  modules.push(part(cyl(1.1, 4.2), 0xdfe3ea, 0, 0, 0, 0, 0, Math.PI / 2));
  modules.push(part(cyl(0.75, 2.4), 0xc8cfda, 3.2, 0, 0, 0, 0, Math.PI / 2));
  modules.push(part(cyl(0.8, 2.2), 0xd6dae2, -0.4, 1.6, 0));
  modules.push(part(new THREE.SphereGeometry(0.85, 20, 12), 0xe8ebf0, -0.4, 2.9, 0));
  for (const x of [-2.1, -0.7, 0.7, 2.1, 4.4]) {
    modules.push(part(cyl(x > 3 ? 0.8 : 1.17, 0.18), 0xc59a48, x, 0, 0, 0, 0, Math.PI / 2));
  }
  for (const x of [-1.4, 0, 1.4]) {
    modules.push(part(new THREE.SphereGeometry(0.22, 12, 8), 0x7fd4ff, x, 0.1, 1.04));
  }
  const habitat = new THREE.Mesh(merge(modules), metal);
  group.add(habitat);

  const panels: THREE.BufferGeometry[] = [];
  const frames: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const p = new THREE.PlaneGeometry(1.9, 5.2);
    p.translate(side * 1.15, 0, 0);
    panels.push(p);
    frames.push(strut([side * 0.12, -2.7, 0], [side * 0.12, 2.7, 0], 0.05, 0xb9a070));
  }
  frames.push(strut([0, -4.5, 0], [0, 3, 0], 0.11, 0xaab2c0));
  frames.push(strut([-2.2, 0, 0], [2.2, 0, 0], 0.05, 0xaab2c0));
  const panelGeo = merge(panels);
  const solarMat = new THREE.MeshStandardMaterial({
    map: solarTexture(), roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide, emissive: 0x0b1440,
  });
  const frameGeo = merge(frames);
  const arrays = [0, 1].map(() => {
    const a = new THREE.Group();
    a.add(new THREE.Mesh(panelGeo, solarMat), new THREE.Mesh(frameGeo, metal));
    group.add(a);
    return a;
  });

  return { group, habitat, arrays };
}
