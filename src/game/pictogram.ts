/** Glowing stick-astronaut cards that show a pose without words. */
import * as THREE from 'three';
import type { PoseId } from './poses';

export type CardId = PoseId | 'starArms' | 'waveB';

type Limb = [elbowX: number, elbowY: number, handX: number, handY: number];
type Figure = { armL: Limb; armR: Limb; legs: number };

// Canvas units relative to the shoulders/hips of a 256x320 card; x positive = outward.
const DOWN: Limb = [24, 34, 32, 72];
const FIGURES: Record<CardId, Figure> = {
  reach: { armL: [30, -34, 32, -80], armR: [30, -34, 32, -80], legs: 16 },
  star: { armL: [40, -10, 78, -26], armR: [40, -10, 78, -26], legs: 54 },
  starArms: { armL: [42, -6, 82, -18], armR: [42, -6, 82, -18], legs: 16 },
  hero: { armL: [24, -38, 22, -84], armR: [44, 22, 14, 52], legs: 22 },
  wave: { armL: [42, -2, 46, -52], armR: DOWN, legs: 16 },
  waveB: { armL: [42, -2, 70, -42], armR: DOWN, legs: 16 },
};

function draw(f: Figure): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d')!;

  g.fillStyle = 'rgba(8,14,34,0.72)';
  g.strokeStyle = '#ffd23a';
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(5, 5, 246, 310, 30);
  g.fill();
  g.stroke();

  g.lineCap = g.lineJoin = 'round';
  g.shadowColor = '#5ff0ff';
  g.shadowBlur = 18;
  g.strokeStyle = g.fillStyle = '#eaffff';
  const line = (width: number, ...p: number[]) => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.stroke();
  };
  const cx = 128, shoulder = 138, hip = 200;
  line(44, cx, shoulder + 4, cx, hip - 8);
  for (const side of [-1, 1]) {
    // side +1 is screen right, which is the suit's "L".
    const a = side === 1 ? f.armL : f.armR;
    const x = cx + side * 22;
    line(21, x, shoulder, x + side * a[0], shoulder + a[1], x + side * a[2], shoulder + a[3]);
    g.beginPath();
    g.arc(x + side * a[2], shoulder + a[3], 15, 0, 7);
    g.fill();
    line(25, cx + side * 13, hip, cx + side * (13 + f.legs * 0.55), hip + 42, cx + side * (13 + f.legs), 280);
  }
  g.beginPath();
  g.arc(cx, 92, 34, 0, 7);
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = '#1c2c55';
  g.beginPath();
  g.ellipse(cx, 92, 23, 19, 0, 0, 7);
  g.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createPictogram() {
  const textures = {} as Record<CardId, THREE.Texture>;
  for (const id of Object.keys(FIGURES) as CardId[]) textures[id] = draw(FIGURES[id]);
  const material = new THREE.MeshBasicMaterial({
    map: textures.reach, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1), material);
  mesh.renderOrder = 15;
  mesh.visible = false;
  return {
    mesh,
    show(id: CardId): void {
      material.map = textures[id];
    },
    dispose(): void {
      for (const t of Object.values(textures)) t.dispose();
      material.dispose();
      mesh.geometry.dispose();
    },
  };
}
