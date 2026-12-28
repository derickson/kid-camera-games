import * as THREE from 'three';

export const TRANSITION_HALF = 0.55;

/** Full-screen wipe: a dust storm (mars) or star streaks (space). Invisible when idle. */
export function createTransition(noise: THREE.Texture) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = {
    uNoise: { value: noise },
    uT: { value: 0 },
    uDust: { value: 0 },
    uColor: { value: new THREE.Vector3() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uT;
      uniform float uDust;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float cover = 1.0 - smoothstep(0.55, 1.0, abs(uT - 1.0));
        vec2 p = vUv;
        float a;
        vec3 col = uColor;
        if (uDust > 0.5) {
          float n = texture2D(uNoise, p * vec2(0.18, 0.4) - vec2(uT * 0.7, 0.0)).r;
          float m = texture2D(uNoise, p * 0.5 - vec2(uT * 1.2, 0.1)).g;
          a = smoothstep(0.0, 0.35, cover * 1.6 - 0.35 + (n - 0.5) * 1.3);
          col *= 0.75 + 0.55 * n + 0.2 * m;
        } else {
          float ang = atan(p.y, p.x) / 6.28318;
          float r = length(p);
          float s = texture2D(uNoise, vec2(ang * 7.0, r * 0.12 - uT * 0.9)).g;
          col += vec3(0.7, 0.85, 1.0) * pow(smoothstep(0.55, 0.8, s), 2.0) * smoothstep(0.05, 0.7, r);
          a = smoothstep(0.0, 0.5, cover * 1.7 - 0.2 - (1.0 - min(r, 1.0)) * 0.2);
        }
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.visible = false;
  return { mesh, uniforms };
}
