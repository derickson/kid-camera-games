import * as THREE from 'three';
import { fbm, mulberry32, noise3, smooth } from './noise';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function canvasTexture(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tileable greyscale fbm used by the sky and transition shaders. */
export function noiseTexture(): THREE.DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      data[i] = fbm((x / n) * 8, (y / n) * 8, 0, 5, 8) * 255;
      data[i + 1] = fbm((x / n) * 16, (y / n) * 16, 7, 4, 16) * 255;
      data[i + 2] = data[i];
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Grainy albedo multiplier plus matching normal map for the ground, tiling every few metres. */
export function groundTextures(kind: 'mars' | 'moon'): { map: THREE.Texture; normalMap: THREE.Texture } {
  const n = 512;
  const rnd = mulberry32(kind === 'mars' ? 5 : 9);
  const height = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      let h = fbm(u * 8, v * 8, 1, 5, 8) * 2.5 + noise3(u * 128, v * 128, 2, 128) * 0.35;
      if (kind === 'mars') {
        const warp = fbm(u * 4, v * 4, 4, 3, 4) * 9;
        h += Math.pow(Math.abs(Math.sin(v * Math.PI * 18 + warp)), 0.6) * 1.1;
      }
      height[y * n + x] = h;
    }
  }
  // Pebbles and pockmarks stamped with wrap-around.
  const stamp = (cx: number, cy: number, r: number, amp: number) => {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        const q = Math.hypot(x, y) / r;
        if (q > 1) continue;
        const i = ((cy + y + n) % n) * n + ((cx + x + n) % n);
        height[i] += amp > 0 ? amp * Math.sqrt(1 - q * q) : amp * (1 - q * q) - amp * 0.5 * Math.exp(-((q - 0.8) ** 2) * 60);
      }
    }
  };
  const count = kind === 'mars' ? 420 : 520;
  for (let i = 0; i < count; i++) {
    const r = 2 + Math.floor(Math.pow(rnd(), 4) * 14);
    const hole = kind === 'moon' && rnd() < 0.55;
    stamp(Math.floor(rnd() * n), Math.floor(rnd() * n), r, (hole ? -0.2 : 0.16) * r * 0.6);
  }

  const [ac, a] = canvas(n, n);
  const [nc, m] = canvas(n, n);
  const albedo = a.createImageData(n, n);
  const normal = m.createImageData(n, n);
  const at = (x: number, y: number) => height[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const grain = rnd();
      const tone = 215 + (at(x, y) - 1.6) * 16 + (grain - 0.5) * 34 + (grain > 0.985 ? 35 : 0);
      albedo.data[i] = albedo.data[i + 1] = albedo.data[i + 2] = Math.max(120, Math.min(255, tone));
      albedo.data[i + 3] = 255;
      const dx = (at(x - 1, y) - at(x + 1, y)) * 1.3;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 1.3;
      const l = Math.hypot(dx, dy, 1);
      normal.data[i] = (dx / l) * 127 + 128;
      normal.data[i + 1] = (dy / l) * 127 + 128;
      normal.data[i + 2] = (1 / l) * 127 + 128;
      normal.data[i + 3] = 255;
    }
  }
  a.putImageData(albedo, 0, 0);
  m.putImageData(normal, 0, 0);
  return { map: canvasTexture(ac, true), normalMap: canvasTexture(nc, false) };
}

/** Equirectangular Earth: oceans, continents, ice and swirly clouds. */
export function earthTexture(): THREE.Texture {
  const w = 1024, h = 512;
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - y / h) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2;
      const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
      const land = fbm(px * 2.2 + 3, py * 2.2 + 7, pz * 2.2 + 1, 6);
      const dry = fbm(px * 5 + 9, py * 5, pz * 5, 3);
      let r = 14, gr = 70, b = 150;
      const shelf = smooth(0.46, 0.52, land);
      r = mix(r, 30, shelf); gr = mix(gr, 130, shelf); b = mix(b, 180, shelf);
      if (land > 0.52) {
        const t = smooth(0.42, 0.62, dry);
        r = mix(46, 176, t); gr = mix(112, 140, t); b = mix(58, 86, t);
      }
      const ice = smooth(1.15, 1.3, Math.abs(lat) + (dry - 0.5) * 0.3);
      r = mix(r, 235, ice); gr = mix(gr, 242, ice); b = mix(b, 250, ice);
      const warp = fbm(px * 3, py * 3, pz * 3 + 5, 3) * 3.2;
      const cloud = smooth(0.5, 0.72, fbm(px * 3 + warp, py * 8 + warp, pz * 3, 5));
      r = mix(r, 250, cloud * 0.92); gr = mix(gr, 250, cloud * 0.92); b = mix(b, 252, cloud * 0.92);
      const i = (y * w + x) * 4;
      img.data[i] = r; img.data[i + 1] = gr; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = canvasTexture(c, false);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

export function deckTexture(): THREE.Texture {
  const n = 512;
  const [c, g] = canvas(n, n);
  const rnd = mulberry32(3);
  g.fillStyle = '#8d96a5';
  g.fillRect(0, 0, n, n);
  const s = n / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 128 + rnd() * 34;
      g.fillStyle = `rgb(${v - 6},${v + 2},${v + 16})`;
      g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 2;
      g.strokeRect(x * s + 9, y * s + 9, s - 18, s - 18);
      g.fillStyle = '#4a515e';
      for (const [bx, by] of [[14, 14], [s - 14, 14], [14, s - 14], [s - 14, s - 14]]) {
        g.beginPath();
        g.arc(x * s + bx, y * s + by, 4, 0, 7);
        g.fill();
      }
      if (rnd() < 0.3) {
        g.fillStyle = 'rgba(30,36,48,0.55)';
        for (let k = 0; k < 6; k++) g.fillRect(x * s + 30, y * s + 34 + k * 11, s - 60, 5);
      }
    }
  }
  return canvasTexture(c, true);
}

export function solarTexture(): THREE.Texture {
  const [c, g] = canvas(256, 512);
  g.fillStyle = '#c9a24e';
  g.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 6; x++) {
      const gap = x >= 3 ? 8 : 0;
      g.fillStyle = (x + y) % 3 ? '#1b2c6b' : '#24398a';
      g.fillRect(6 + x * 39 + gap, 5 + y * 31.6, 36, 28);
    }
  }
  return canvasTexture(c, true);
}

/** Soft round sprite. */
export function glowTexture(): THREE.Texture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
