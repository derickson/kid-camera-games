/** Procedural textures and the shared material set. Textures are skipped when there is no DOM. */
import {
  CanvasTexture, Color, DoubleSide, EquirectangularReflectionMapping, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, ShaderMaterial, Texture, Vector2,
} from 'three';

const hasDom = typeof document !== 'undefined';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (!hasDom) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  return ctx ? [c, ctx] : null;
}

/** Small deterministic PRNG so the suit looks the same every run. */
function rng(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Tiling normal map for woven outer fabric with soft creases. */
function fabricNormal(): Texture | null {
  const size = 256;
  const made = canvas(size, size);
  if (!made) return null;
  const [c, ctx] = made;
  const rand = rng(7);
  const height = new Float32Array(size * size);
  const creases = Array.from({ length: 26 }, () => ({
    x: rand() * size, y: rand() * size, len: 18 + rand() * 55, wid: 3 + rand() * 7,
    ang: (rand() - 0.5) * 0.9, amp: (rand() - 0.5) * 3.2,
  }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = ((x % 4 < 2) !== (y % 4 < 2) ? 0.16 : 0) + rand() * 0.08;
      for (const k of creases) {
        let dx = x - k.x, dy = y - k.y;
        dx -= Math.round(dx / size) * size;
        dy -= Math.round(dy / size) * size;
        const a = (dx * Math.cos(k.ang) + dy * Math.sin(k.ang)) / k.len;
        const b = (-dx * Math.sin(k.ang) + dy * Math.cos(k.ang)) / k.wid;
        const d = a * a + b * b;
        if (d < 4) v += k.amp * Math.exp(-d * 1.6);
      }
      height[y * size + x] = v;
    }
  }
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 0.8;
      const ny = (at(x, y + 1) - at(x, y - 1)) * 0.8;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (nx / l) * 127.5 + 127.5;
      img.data[i + 1] = (ny / l) * 127.5 + 127.5;
      img.data[i + 2] = (1 / l) * 127.5 + 127.5;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Colour map with faint stitched panel seams, for fabric limbs and the hard torso. */
function seamMap(vertical: number[], horizontal: number[]): Texture | null {
  const size = 512;
  const made = canvas(size, size);
  if (!made) return null;
  const [c, ctx] = made;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const rand = rng(11);
  for (let i = 0; i < 90; i++) {
    const x = rand() * size, y = rand() * size, r = 14 + rand() * 50;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(150,156,168,0.07)');
    g.addColorStop(1, 'rgba(150,156,168,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const seam = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(70,76,90,0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    const vert = x0 === x1;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(90,96,110,0.3)';
    ctx.lineWidth = 1.5;
    for (const off of [-6, 6]) {
      ctx.beginPath();
      ctx.moveTo(x0 + (vert ? off : 0), y0 + (vert ? 0 : off));
      ctx.lineTo(x1 + (vert ? off : 0), y1 + (vert ? 0 : off));
      ctx.stroke();
    }
  };
  for (const u of vertical) seam(u * size, 0, u * size, size);
  for (const v of horizontal) seam(0, v * size, size, v * size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Soft studio-like sky used for the reflections on the visor and hardware. */
function envMap(): Texture | null {
  const made = canvas(512, 256);
  if (!made) return null;
  const [c, ctx] = made;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#dfeaff');
  g.addColorStop(0.42, '#8fa6cc');
  g.addColorStop(0.52, '#39405a');
  g.addColorStop(0.6, '#8a6a52');
  g.addColorStop(1, '#2a2220');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Soft boxes. u = 0.75 faces +z (the viewer) in three's equirectangular lookup.
  const box = (x: number, y: number, w: number, h: number) => {
    ctx.filter = 'blur(7px)';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.filter = 'none';
  };
  box(300, 38, 54, 46);
  box(440, 60, 26, 70);
  box(120, 40, 80, 30);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.mapping = EquirectangularReflectionMapping;
  return t;
}

/** A flat colour baked into vertex colours of a shared material. */
export interface Tint {
  material: MeshStandardMaterial;
  color: number;
}

export interface Materials {
  fabric: MeshStandardMaterial;
  soft: Tint;
  shell: MeshStandardMaterial;
  grey: Tint;
  dark: Tint;
  metal: MeshStandardMaterial;
  accent: MeshStandardMaterial;
  lining: MeshStandardMaterial;
  cap: MeshStandardMaterial;
  lamp: MeshStandardMaterial;
  visor: MeshStandardMaterial;
  glass: ShaderMaterial;
  setAccent(color: number): void;
  dispose(): void;
}

export function createMaterials(): Materials {
  const normal = fabricNormal();
  const limbSeams = seamMap([0.02, 0.27, 0.73], [0.5]);
  const shellSeams = seamMap([0.12, 0.38], [0.3]);
  const env = envMap();
  const std = (p: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(p);
  const weave = (scale: number) => ({ normalMap: normal, normalScale: new Vector2(scale, scale) });

  const fabric = std({ color: 0xe9e9e6, roughness: 0.78, map: limbSeams, ...weave(0.55) });
  const matte = std({ color: 0xffffff, roughness: 0.68, vertexColors: true, ...weave(0.6) });
  const soft: Tint = { material: matte, color: 0xd4d6d8 };
  const shell = std({ color: 0xeeeeec, roughness: 0.42, map: shellSeams, envMap: env, envMapIntensity: 0.25 });
  const grey: Tint = { material: matte, color: 0x858c97 };
  const dark: Tint = { material: matte, color: 0x2b2f38 };
  const metal = std({ color: 0xb4bac4, roughness: 0.32, metalness: 0.85, envMap: env });
  const accent = std({ color: 0xd8402f, roughness: 0.55, ...weave(0.4) });
  const lining = std({ color: 0x0b0d14, roughness: 0.95, side: DoubleSide });
  const cap = std({ color: 0xffffff, roughness: 0.9, vertexColors: true, side: DoubleSide });
  const lamp = std({ color: 0xffffff, emissive: 0xfff3cf, emissiveIntensity: 1.1, roughness: 0.3 });
  const visor = std({
    color: 0xffc04a, metalness: 1, roughness: 0.13, envMap: env, envMapIntensity: 1.35,
    emissive: 0x2a1700,
  });

  const glass = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new Color(0xbfd8ff) } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        vP = normalize(position);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 tint;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float f = 1.0 - clamp(dot(n, v), 0.0, 1.0);
        vec3 r = reflect(-v, n);
        // Two soft window glints kept away from the middle of the face.
        float g1 = smoothstep(0.955, 0.992, dot(r, normalize(vec3(-0.72, 0.62, 0.31))));
        float g2 = smoothstep(0.975, 0.998, dot(r, normalize(vec3(0.82, -0.28, 0.5))));
        float rim = pow(f, 2.6);
        float edge = smoothstep(0.55, 0.95, f) * 0.25;
        float a = 0.025 + rim * 0.55 + edge + g1 * 0.5 + g2 * 0.22;
        vec3 c = mix(tint * 0.75, vec3(1.0), clamp(g1 + g2 + rim, 0.0, 1.0));
        gl_FragColor = vec4(c, clamp(a, 0.0, 0.85));
        #include <colorspace_fragment>
      }`,
  });

  return {
    fabric, soft, shell, grey, dark, metal, accent, lining, cap, lamp, visor, glass,
    setAccent(color) {
      accent.color.setHex(color);
    },
    dispose() {
      for (const m of [fabric, matte, shell, metal, accent, lining, cap, lamp, visor, glass]) m.dispose();
      for (const t of [normal, limbSeams, shellSeams, env]) t?.dispose();
    },
  };
}
