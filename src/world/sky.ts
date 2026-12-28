import * as THREE from 'three';

// Sky colours are authored directly in sRGB (no tone mapping) so they match the fog exactly.
const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDir = world.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const marsFragment = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSun;
  uniform float uTime;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float el = d.y;
    float az = atan(d.x, -d.z);
    vec3 col = mix(vec3(0.93, 0.66, 0.42), vec3(0.76, 0.43, 0.27), smoothstep(0.0, 0.11, el));
    col = mix(col, vec3(0.36, 0.19, 0.17), smoothstep(0.08, 0.22, el));
    col = mix(col, vec3(0.13, 0.08, 0.11), smoothstep(0.2, 0.42, el));
    float streak = texture2D(uNoise, vec2(az * 0.55 + uTime * 0.0025, el * 3.2)).r;
    float fine = texture2D(uNoise, vec2(az * 1.3 - uTime * 0.004, el * 7.0 + 0.37)).g;
    float band = smoothstep(-0.02, 0.05, el) * (1.0 - smoothstep(0.12, 0.3, el));
    col += vec3(0.20, 0.13, 0.08) * smoothstep(0.5, 0.85, streak * 0.75 + fine * 0.25) * band;
    float a = acos(clamp(dot(d, uSun), -1.0, 1.0));
    col += vec3(0.55, 0.45, 0.34) * exp(-a * 17.0) + vec3(0.2, 0.15, 0.11) * exp(-a * 4.5);
    col = mix(col, vec3(1.0, 0.97, 0.9), 1.0 - smoothstep(0.0085, 0.0115, a));
    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const spaceFragment = /* glsl */ `
  uniform sampler2D uNoise;
  uniform sampler2D uEarth;
  uniform vec3 uSun;
  uniform vec3 uPlanet;
  uniform float uRadius;
  uniform vec3 uLight;
  uniform float uTime;
  uniform float uSpin;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  vec3 stars(vec3 d, float scale, float density) {
    vec3 p = d * scale;
    vec3 c = floor(p);
    float h = hash(c);
    if (h < density) return vec3(0.0);
    vec3 off = vec3(hash(c + 1.3), hash(c + 2.7), hash(c + 4.1)) - 0.5;
    float r = length(p - c - 0.5 - off * 0.5);
    float b = (h - density) / (1.0 - density);
    float twinkle = 0.8 + 0.2 * sin(uTime * (1.0 + b * 3.0) + h * 90.0);
    vec3 tint = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.9, 0.75), hash(c + 9.0));
    return tint * smoothstep(0.34, 0.04, r) * (0.35 + b) * twinkle;
  }

  void main() {
    vec3 d = normalize(vDir);
    vec3 col = vec3(0.008, 0.011, 0.025);
    float band = exp(-pow(dot(d, normalize(vec3(0.45, -0.85, 0.28))) * 4.0 + 0.6, 2.0));
    float cloud = texture2D(uNoise, d.xy * 1.6).r * texture2D(uNoise, d.xy * 3.7 + 0.3).g;
    col += vec3(0.10, 0.09, 0.19) * band * cloud * 1.7;
    col += stars(d, 170.0, 0.975) + stars(d, 75.0, 0.985) + stars(d, 330.0, 0.95) * (0.25 + band * 0.4);

    float sunA = acos(clamp(dot(d, uSun), -1.0, 1.0));
    col += vec3(1.0, 0.95, 0.85) * (exp(-sunA * 40.0) + 0.18 * exp(-sunA * 8.0));

    float b = dot(d, uPlanet);
    float ang = acos(clamp(b, -1.0, 1.0));
    float R = asin(uRadius);
    float disc = b * b - 1.0 + uRadius * uRadius;
    if (disc > 0.0 && b > 0.0) {
      vec3 n = (d * (b - sqrt(disc)) - uPlanet) / uRadius;
      // Spin about an axis tilted toward the viewer so the equator crosses the visible face.
      vec3 axis = normalize(vec3(0.35, 0.55, -0.76));
      vec3 t1 = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
      vec3 t2 = cross(axis, t1);
      vec3 p = vec3(dot(n, t1), dot(n, axis), dot(n, t2));
      vec2 uv = vec2(atan(p.z, p.x) / 6.28318 + uTime * uSpin, asin(clamp(p.y, -1.0, 1.0)) / 3.14159 + 0.5);
      vec3 surf = texture2D(uEarth, uv).rgb;
      surf *= 0.9 + 0.2 * texture2D(uNoise, uv * vec2(14.0, 7.0)).g;
      float lit = smoothstep(-0.15, 0.55, dot(n, uLight));
      vec3 planet = surf * (0.07 + lit * 0.82);
      float rim = 1.0 - clamp(dot(n, -d), 0.0, 1.0);
      planet = mix(planet, vec3(0.42, 0.72, 1.0) * (0.25 + lit * 0.85), pow(rim, 2.6));
      col = mix(col, planet, smoothstep(0.0, 0.0012, R - ang));
    }
    float edge = ang - R;
    float side = 0.35 + 0.65 * clamp(dot(normalize(d - uPlanet * b), uLight) + 0.6, 0.0, 1.0);
    float glow = edge > 0.0 ? exp(-edge / (R * 0.035)) + 0.35 * exp(-edge / (R * 0.14)) : exp(edge / (R * 0.012));
    col += vec3(0.25, 0.55, 1.0) * glow * side * 0.8;
    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SkyOptions {
  noise: THREE.Texture;
  earth?: THREE.Texture;
}

export function createSky(kind: 'mars' | 'space', opts: SkyOptions): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: kind === 'mars' ? marsFragment : spaceFragment,
    uniforms: {
      uNoise: { value: opts.noise },
      uEarth: { value: opts.earth ?? null },
      uSun: { value: new THREE.Vector3(0, 0.15, -1).normalize() },
      uPlanet: { value: new THREE.Vector3(0, -1, 0) },
      uRadius: { value: 0.1 },
      uLight: { value: new THREE.Vector3(-0.6, 0.55, 0.55).normalize() },
      uSpin: { value: 0.002 },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
