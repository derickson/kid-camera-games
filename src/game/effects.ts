/** Pooled sparkles and confetti. */
import * as THREE from 'three';

const SPARKS = 420;
const CONFETTI = 200;
const COLORS = [0xffd23a, 0xff5a4e, 0x4db8ff, 0x58e08a, 0xc77dff, 0xffffff];

export function createEffects() {
  const group = new THREE.Group();

  const pos = new Float32Array(SPARKS * 3);
  const col = new Float32Array(SPARKS * 3);
  const size = new Float32Array(SPARKS);
  const vel = new Float32Array(SPARKS * 3);
  const life = new Float32Array(SPARKS);
  const max = new Float32Array(SPARKS);
  const base = new Float32Array(SPARKS);
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('color', colAttr);
  geometry.setAttribute('aSize', sizeAttr);
  const material = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1500 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 color;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / -mv.z;
      }
    `,
    // Four-pointed twinkle.
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float star = max(0.0, 1.0 - (sqrt(abs(p.x)) + sqrt(abs(p.y))));
        float core = max(0.0, 1.0 - length(p) * 2.4);
        float a = clamp(star * 2.5 + core, 0.0, 1.0);
        gl_FragColor = vec4(mix(vColor, vec3(1.0), core), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 20;
  points.visible = false;
  group.add(points);

  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.045, 0.07),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, fog: false }),
    CONFETTI,
  );
  confetti.frustumCulled = false;
  confetti.visible = false;
  confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color();
  for (let i = 0; i < CONFETTI; i++) confetti.setColorAt(i, c.setHex(COLORS[i % COLORS.length]));
  group.add(confetti);
  const cPos = new Float32Array(CONFETTI * 3);
  const cVel = new Float32Array(CONFETTI * 3);
  const cRot = new Float32Array(CONFETTI * 3);
  const dummy = new THREE.Object3D();

  let next = 0;
  let alive = 0;
  let confettiTime = 0;
  let confettiGravity = 2;

  function burst(x: number, y: number, z: number, hex: number, count: number, speed: number): void {
    // Raw sRGB values: the shader writes straight to the screen.
    const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    for (let k = 0; k < count; k++) {
      const i = next;
      next = (next + 1) % SPARKS;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = Math.cos(a) * s;
      vel[i * 3 + 1] = Math.sin(a) * s;
      vel[i * 3 + 2] = (Math.random() - 0.5) * s;
      const white = Math.random() < 0.25;
      col[i * 3] = white ? 1 : r; col[i * 3 + 1] = white ? 1 : g; col[i * 3 + 2] = white ? 0.9 : b;
      life[i] = max[i] = 0.55 + Math.random() * 0.6;
      base[i] = 0.035 + Math.random() * 0.07;
    }
    colAttr.needsUpdate = true;
    alive = 1.3;
    points.visible = true;
  }

  return {
    group,
    burst,
    /** A shower across the view; width is the visible half width at the stage. */
    celebrate(halfW: number, gravity: number): void {
      confettiGravity = Math.max(0.7, gravity * 0.45);
      confettiTime = 4.2;
      confetti.visible = true;
      for (let i = 0; i < CONFETTI; i++) {
        cPos[i * 3] = (Math.random() * 2 - 1) * halfW * 1.1;
        cPos[i * 3 + 1] = 2.3 + Math.random() * 1.8 - (i % 3 === 0 ? 1.4 : 0);
        cPos[i * 3 + 2] = -0.8 + Math.random() * 1.6;
        cVel[i * 3] = (Math.random() - 0.5) * 0.5;
        cVel[i * 3 + 1] = -0.2 - Math.random() * 0.5;
        cVel[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
        cRot[i * 3] = Math.random() * 6;
        cRot[i * 3 + 1] = Math.random() * 6;
        cRot[i * 3 + 2] = 2 + Math.random() * 6;
      }
    },
    clear(): void {
      life.fill(0);
      size.fill(0);
      sizeAttr.needsUpdate = true;
      points.visible = false;
      confetti.visible = false;
      alive = confettiTime = 0;
    },
    update(dt: number, pixelScale: number): void {
      material.uniforms.uScale.value = pixelScale;
      if (alive > 0) {
        alive -= dt;
        const drag = Math.exp(-2.6 * dt);
        for (let i = 0; i < SPARKS; i++) {
          if (life[i] <= 0) {
            size[i] = 0;
            continue;
          }
          life[i] -= dt;
          vel[i * 3] *= drag;
          vel[i * 3 + 1] = vel[i * 3 + 1] * drag - 0.5 * dt;
          vel[i * 3 + 2] *= drag;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          size[i] = base[i] * Math.min(1, (life[i] / max[i]) * 2);
        }
        posAttr.needsUpdate = true;
        sizeAttr.needsUpdate = true;
        if (alive <= 0) points.visible = false;
      }
      if (confettiTime > 0) {
        confettiTime -= dt;
        const fade = Math.min(1, confettiTime);
        for (let i = 0; i < CONFETTI; i++) {
          const j = i * 3;
          cVel[j + 1] = Math.max(-0.35 - confettiGravity * 0.35, cVel[j + 1] - confettiGravity * dt * 0.5);
          cPos[j] += (cVel[j] + Math.sin(cRot[j] * 2) * 0.12) * dt;
          cPos[j + 1] += cVel[j + 1] * dt;
          cPos[j + 2] += cVel[j + 2] * dt;
          cRot[j] += cRot[j + 2] * dt;
          cRot[j + 1] += cRot[j + 2] * 0.6 * dt;
          dummy.position.set(cPos[j], cPos[j + 1], cPos[j + 2]);
          dummy.rotation.set(cRot[j], cRot[j + 1], cRot[j] * 0.3);
          dummy.scale.setScalar(Math.max(0, fade));
          dummy.updateMatrix();
          confetti.setMatrixAt(i, dummy.matrix);
        }
        confetti.instanceMatrix.needsUpdate = true;
        if (confettiTime <= 0) confetti.visible = false;
      }
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      confetti.geometry.dispose();
      (confetti.material as THREE.Material).dispose();
      confetti.dispose();
    },
  };
}
