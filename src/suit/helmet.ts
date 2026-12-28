/** Bubble helmet: white shroud, clear glass, the player's face on a curved plane, gold visor. */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh,
  PlaneGeometry, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FaceFrame } from '../types';
import { DIM } from './dims';
import { Builder, place } from './geometry';
import type { Materials } from './materials';

const R = DIM.helmet;
/** Normalised depth of the face opening: glass in front of it, white shroud behind. */
const CUT = 0.33;
const CUT_ANGLE = Math.acos(CUT);
const FACE_SIZE = 0.36;

/** Sphere cap around +z spanning polar angles [a0, a1], scaled to the helmet ellipsoid. */
function cap(a0: number, a1: number, scale: number, seg = 44): BufferGeometry {
  const g = new SphereGeometry(1, seg, 18, 0, Math.PI * 2, a0, a1 - a0);
  g.rotateX(Math.PI / 2);
  g.scale(R.x * scale, R.y * scale, R.z * scale);
  return g;
}

/** Soft communications cap framing the face: a dished oval ring with a white crown stripe. */
function hood(): BufferGeometry {
  const seg = 64;
  // radius x, radius y, depth, shading
  const rows: [number, number, number, number][] = [
    [0.092, 0.118, -0.034, 0.25], [0.122, 0.15, 0.01, 0.6], [0.138, 0.165, 0.032, 1],
    [0.166, 0.185, 0.028, 0.95], [0.19, 0.198, -0.004, 0.55], [0.205, 0.202, -0.04, 0.2],
  ];
  const white = new Color(0xf1f0ea), grey = new Color(0x777a84), brown = new Color(0x4a352a), c = new Color();
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const [rx, ry, z, shade] of rows) {
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      pos.push(x, y, z);
      const look = y > 0 && Math.abs(x) < 0.055 ? white : y < -0.12 ? grey : brown;
      c.copy(look).multiplyScalar(shade);
      col.push(c.r, c.g, c.b);
    }
  }
  const n = seg + 1;
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * n + j, b = a + 1, d = a + n, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function faceMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: null as Texture | null }, fade: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float fade;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(map, vUv);
        vec2 p = (vUv - 0.5) * 2.0;
        // Darken toward the edge and under the brim so the face sits inside the helmet.
        float vignette = 1.0 - 0.5 * smoothstep(0.55, 1.05, length(p * vec2(1.04, 0.94)));
        float brim = 1.0 - 0.18 * smoothstep(0.35, 0.95, p.y);
        vec3 c = t.rgb * vignette * brim * vec3(0.98, 0.99, 1.02) * 1.04;
        gl_FragColor = vec4(c, t.a * fade);
        #include <colorspace_fragment>
      }`,
  });
}

export class Helmet {
  /** Fixed to the torso (shell, glass, visor). */
  readonly group = new Group();
  /** Rotates with the player's head (face and hood). */
  readonly head = new Group();
  private visor: Mesh;
  private face: Mesh;
  private material = faceMaterial();
  private texture: CanvasTexture | null = null;
  private version = -1;
  /** 0 = visor down, 1 = fully raised. */
  private open = 0;

  constructor(m: Materials) {
    const shell = new Builder();
    // Dark lining seen behind the face, white shroud outside.
    shell.add(m.lining, cap(CUT_ANGLE, Math.PI, 0.985));
    shell.add(m.shell, cap(CUT_ANGLE - 0.02, Math.PI, 1.05));
    const rimZ = R.z * CUT * 1.03;
    const rim = Math.sin(CUT_ANGLE);
    const oval = (tube: number, grow: number, z: number) =>
      place(new TorusGeometry(1, tube / (R.y * rim), 10, 56), 0, 0, z, 0, 0, 0,
        R.x * rim * grow, R.y * rim * grow, R.y * rim);
    shell.add(m.shell, oval(0.02, 1.045, rimZ - 0.002));
    shell.add(m.dark, oval(0.008, 0.985, rimZ + 0.012));
    for (const s of [1, -1]) {
      // Side hinge pods.
      shell.add(m.grey, place(new CylinderGeometry(0.056, 0.064, 0.042, 28), s * 0.243, -0.01, 0.02, 0, 0, s * -Math.PI / 2));
      shell.add(m.shell, place(new CylinderGeometry(0.036, 0.04, 0.022, 24), s * 0.269, -0.01, 0.02, 0, 0, s * -Math.PI / 2));
      shell.add(m.accent, place(new TorusGeometry(0.044, 0.006, 8, 28), s * 0.265, -0.01, 0.02, 0, Math.PI / 2, 0));
      // Lamps.
      shell.add(m.grey, place(new RoundedBoxGeometry(0.07, 0.05, 0.085, 2, 0.015), s * 0.19, 0.155, 0.055, 0, s * 0.25, s * -0.62));
      shell.add(m.lamp, place(new RoundedBoxGeometry(0.046, 0.028, 0.012, 2, 0.005), s * 0.182, 0.152, 0.102, 0, s * 0.25, s * -0.62));
    }
    shell.build(this.group);

    const glass = new Mesh(cap(0, CUT_ANGLE, 1.0), m.glass);
    glass.renderOrder = 12;
    this.group.add(glass);

    // The visor turns about the helmet's x axis and tucks under the back of the shroud.
    this.visor = new Mesh(cap(0, CUT_ANGLE, 0.965), m.visor);
    this.visor.renderOrder = 1;
    this.group.add(this.visor);

    const hoodBuilder = new Builder();
    hoodBuilder.add(m.cap, hood());
    const inner = new Group();
    inner.position.z = 0.018;
    hoodBuilder.build(inner, false);

    const plane = new PlaneGeometry(FACE_SIZE, FACE_SIZE, 24, 24);
    const pos = plane.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / (FACE_SIZE / 2), y = pos.getY(i) / (FACE_SIZE / 2);
      pos.setZ(i, -0.05 * x * x - 0.022 * y * y);
    }
    this.face = new Mesh(plane, this.material);
    this.face.position.z = 0.086;
    this.face.renderOrder = 10;
    this.face.visible = false;
    this.head.add(inner, this.face);
    this.group.add(this.head);
  }

  update(face: FaceFrame | null, dt: number): void {
    const valid = !!face?.valid;
    if (face && valid) {
      if (!this.texture || this.texture.image !== face.canvas) {
        this.texture?.dispose();
        this.texture = new CanvasTexture(face.canvas);
        this.texture.colorSpace = SRGBColorSpace;
        this.material.uniforms.map.value = this.texture;
        this.version = face.version;
      } else if (this.version !== face.version) {
        this.texture.needsUpdate = true;
        this.version = face.version;
      }
    }
    const target = valid ? 1 : 0;
    const step = dt * (valid ? 1.25 : 2.5);
    this.open = target > this.open ? Math.min(target, this.open + step) : Math.max(target, this.open - step);
    const t = this.open * this.open * (3 - 2 * this.open);
    this.visor.rotation.x = -2.75 * t;
    this.visor.visible = this.open < 0.999;
    this.face.visible = this.texture !== null && this.open > 0.001;
    this.material.uniforms.fade.value = Math.min(1, this.open * 4);
  }

  dispose(): void {
    this.texture?.dispose();
    this.material.dispose();
  }
}
