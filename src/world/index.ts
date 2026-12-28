import * as THREE from 'three';
import type { WorldId, WorldStage } from '../types';
import { WORLDS, WORLD_ORDER } from './info';
import { marsDunes, marsHeight, moonHeight } from './noise';
import { dustPoints, habitatGeometry, landerGeometry, roverGeometry, scatterRocks } from './props';
import { createSky } from './sky';
import { createStation } from './station';
import { terrain } from './terrain';
import { earthTexture, groundTextures, noiseTexture } from './textures';
import { createTransition, TRANSITION_HALF } from './transition';

interface Look {
  fog: [color: number, near: number, far: number];
  key: [color: number, intensity: number, x: number, y: number, z: number];
  rim: [color: number, intensity: number, x: number, y: number, z: number];
  hemi: [sky: number, ground: number, intensity: number];
  envIntensity: number;
  /** Environment map: zenith, horizon, nadir. */
  env: [number, number, number];
  wipe: [r: number, g: number, b: number, dust: number];
}

const LOOKS: Record<WorldId, Look> = {
  mars: {
    fog: [0xe6a66c, 16, 135],
    key: [0xffefdc, 2.0, -2.6, 3.6, 3.0],
    rim: [0xff9a55, 2.2, 3.0, 1.8, -2.5],
    hemi: [0xffdcc4, 0x6a2e18, 0.75],
    envIntensity: 0.55,
    env: [0x4a2a22, 0xe8a867, 0x6b3018],
    wipe: [0.72, 0.4, 0.22, 1],
  },
  moon: {
    fog: [0x000000, 500, 600],
    key: [0xfff6ea, 2.4, -3.6, 3.0, 2.2],
    rim: [0x8fb4ff, 2.0, 3.0, 2.2, -2.2],
    hemi: [0x9db1d8, 0x55524e, 0.6],
    envIntensity: 0.6,
    env: [0x05070f, 0x39414f, 0x55524c],
    wipe: [0.02, 0.03, 0.08, 0],
  },
  orbit: {
    fog: [0x000000, 500, 600],
    key: [0xfff4e6, 2.2, -3.0, 3.2, 2.8],
    rim: [0x4fb4ff, 2.6, 2.6, 0.8, -2.4],
    hemi: [0xaebfe8, 0x2f5f9e, 0.75],
    envIntensity: 0.7,
    env: [0x070b18, 0x3b72b8, 0x16467e],
    wipe: [0.02, 0.05, 0.11, 0],
  },
};

/** An environment for helmet reflections: a gradient dome plus two bright soft boxes. */
function makeEnvironment(pmrem: THREE.PMREMGenerator, look: Look): THREE.Texture {
  const scene = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 32, 24);
  const p = g.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const [zen, hor, nad] = look.env.map((h) => new THREE.Color(h));
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10;
    c.copy(hor).lerp(y > 0 ? zen : nad, Math.min(1, Math.abs(y) * 2.2));
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const softbox = (hex: number, power: number, x: number, y: number, z: number, size: number) => {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(size, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z).setLength(8);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  softbox(look.key[0], 7, look.key[2], look.key[3], look.key[4], 1.1);
  softbox(look.rim[0], 3, look.rim[2], look.rim[3], look.rim[4], 1.8);
  const texture = pmrem.fromScene(scene, 0.015).texture;
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return texture;
}

export function createWorldStage(renderer: THREE.WebGLRenderer, scene: THREE.Scene): WorldStage {
  const root = new THREE.Group();
  root.name = 'world';
  renderer.shadowMap.enabled = true;

  const noise = noiseTexture();
  const earth = earthTexture();
  const fog = new THREE.Fog(0, 10, 100);
  scene.fog = fog;

  const key = new THREE.DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const sc = key.shadow.camera;
  sc.left = -2.4; sc.right = 2.4; sc.top = 2.6; sc.bottom = -2.2; sc.near = 0.5; sc.far = 12;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3;
  key.target.position.set(0, 0.8, 0);
  const rim = new THREE.DirectionalLight();
  const hemi = new THREE.HemisphereLight();
  root.add(key, key.target, rim, hemi);

  const rockMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2, flatShading: true });
  const groundMaterial = (kind: 'mars' | 'moon') => {
    const t = groundTextures(kind);
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: t.map,
      normalMap: t.normalMap,
      normalScale: kind === 'mars' ? new THREE.Vector2(1.7, 1.7) : new THREE.Vector2(0.9, 0.9),
      roughness: 0.96,
    });
  };
  const ground = (geometry: THREE.BufferGeometry, kind: 'mars' | 'moon') => {
    const m = new THREE.Mesh(geometry, groundMaterial(kind));
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  };

  // --- Mars ---
  const mars = new THREE.Group();
  const marsSky = createSky('mars', { noise });
  const rover = new THREE.Mesh(roverGeometry(), rockMetal);
  const habitat = new THREE.Mesh(habitatGeometry(), rockMetal);
  const marsDust = dustPoints(0xffd2a0, 0.022, 0.6, 320, 0.35);
  mars.add(
    marsSky,
    ground(
      terrain(marsHeight, { low: 0x8c3a1a, mid: 0xb4561f, high: 0xeb9a50, far: 0x8c3f27 }, (x, z) => marsDunes(x, z).shade),
      'mars',
    ),
    scatterRocks(marsHeight, 4, 170, 0x84472f),
    rover,
    habitat,
    marsDust,
  );

  // --- Moon ---
  const moon = new THREE.Group();
  const moonSky = createSky('space', { noise, earth });
  moonSky.material.uniforms.uSpin.value = 0.004;
  const lander = new THREE.Mesh(landerGeometry(), rockMetal);
  const base = new THREE.Mesh(habitatGeometry(), rockMetal);
  const moonDust = dustPoints(0xcfd8ee, 0.01, 0.35, 90, 0.05);
  moon.add(
    moonSky,
    ground(terrain(moonHeight, { low: 0x6c6b6d, mid: 0x8b8987, high: 0xb4b1ab, far: 0x77767a }), 'moon'),
    scatterRocks(moonHeight, 12, 210, 0x8d8a86),
    lander,
    base,
    moonDust,
  );

  // --- Orbit ---
  const orbit = new THREE.Group();
  const orbitSky = createSky('space', { noise, earth });
  orbitSky.material.uniforms.uSpin.value = 0.0035;
  const station = createStation(rockMetal);
  const glints = dustPoints(0xbfe6ff, 0.009, 0.7, 70, 0.08);
  orbit.add(orbitSky, station.group, glints);

  const groups: Record<WorldId, THREE.Group> = { mars, moon, orbit };
  const dusts = [marsDust, moonDust, glints];
  const skies = [marsSky, moonSky, orbitSky];
  root.add(mars, moon, orbit);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environments = {} as Record<WorldId, THREE.Texture>;
  for (const id of WORLD_ORDER) environments[id] = makeEnvironment(pmrem, LOOKS[id]);
  pmrem.dispose();

  const transition = createTransition(noise);
  root.add(transition.mesh);

  // --- Layout: keep landmarks in view for any aspect ratio. ---
  const size = new THREE.Vector2();
  let aspect = 0;
  const TAN = Math.tan(THREE.MathUtils.degToRad(16));
  /** Unit direction for a normalised screen position (-1..1) with the integrator's camera. */
  const direction = (out: THREE.Vector3, sx: number, sy: number, a: number) =>
    out.set(sx * TAN * a, sy * TAN - 0.01, -1).normalize();

  function layout(a: number): void {
    const portrait = a < 1;
    /** World x that appears at screen fraction sx when at depth z. */
    const atX = (sx: number, z: number) => sx * TAN * a * (5.2 - z);

    direction(marsSky.material.uniforms.uSun.value, portrait ? 0.62 : 0.46, portrait ? 0.45 : 0.56, a);
    const rz = portrait ? -21 : -17;
    rover.position.set(atX(portrait ? 0.66 : 0.6, rz), marsHeight(atX(portrait ? 0.66 : 0.6, rz), rz), rz);
    rover.rotation.y = -0.5;
    rover.scale.setScalar(portrait ? 0.9 : 1);
    const hz = portrait ? -48 : -37;
    const hx = atX(portrait ? -0.7 : -0.62, hz);
    habitat.position.set(hx, marsHeight(hx, hz) - 0.2, hz);
    habitat.rotation.y = 0.3;
    habitat.scale.setScalar(portrait ? 0.8 : 0.85);

    const m = moonSky.material.uniforms;
    direction(m.uPlanet.value, portrait ? -0.56 : -0.55, portrait ? 0.54 : 0.52, a);
    m.uRadius.value = portrait ? 0.047 : 0.075;
    m.uSun.value.set(-1, 0.55, -0.4).normalize();
    m.uLight.value.set(-0.7, 0.35, 0.62).normalize();
    const lz = portrait ? -24 : -16;
    const lx = atX(portrait ? 0.62 : 0.58, lz);
    lander.position.set(lx, moonHeight(lx, lz) - 0.05, lz);
    lander.rotation.y = 0.5;
    const bz = -48;
    const bx = atX(portrait ? -0.66 : -0.55, bz);
    base.position.set(bx, moonHeight(bx, bz), bz);

    const o = orbitSky.material.uniforms;
    // Planet of angular radius R whose limb crosses just below the middle of the screen.
    const R = portrait ? 0.46 : 0.7;
    const down = R + 0.005;
    o.uPlanet.value.set(portrait ? 0.02 : 0.08, -Math.sin(down), -Math.cos(down)).normalize();
    o.uRadius.value = Math.sin(R);
    o.uSun.value.set(-0.9, 0.5, -0.6).normalize();
    o.uLight.value.set(-0.45, 0.75, 0.48).normalize();
    station.habitat.position.set(atX(portrait ? -0.62 : -0.66, -22), portrait ? 3.0 : 2.2, -22);
    station.habitat.rotation.set(0.1, 0.45, 0.14);
    station.habitat.scale.setScalar(portrait ? 0.62 : 0.95);
    station.arrays[0].position.set(atX(portrait ? 0.82 : 0.76, -18), portrait ? 3.4 : 2.7, -18);
    station.arrays[0].rotation.set(0.15, -0.5, -0.28);
    station.arrays[0].scale.setScalar(portrait ? 0.55 : 0.82);
    station.arrays[1].position.set(atX(portrait ? -1.25 : -0.92, -26), portrait ? 1 : 1.6, -26);
    station.arrays[1].rotation.set(-0.1, 0.5, 0.35);
    station.arrays[1].scale.setScalar(0.7);
  }

  let current = WORLDS.mars;
  let shown: WorldId = 'mars';
  /** Transition clock in units of TRANSITION_HALF: 0..1 covers, 1..2 reveals; -1 idle. */
  let wipe = -1;

  function apply(id: WorldId): void {
    shown = id;
    const look = LOOKS[id];
    for (const w of WORLD_ORDER) groups[w].visible = w === id;
    fog.color.setHex(look.fog[0]);
    fog.near = look.fog[1];
    fog.far = look.fog[2];
    key.color.setHex(look.key[0]);
    key.intensity = look.key[1];
    key.position.set(look.key[2], look.key[3], look.key[4]);
    rim.color.setHex(look.rim[0]);
    rim.intensity = look.rim[1];
    rim.position.set(look.rim[2], look.rim[3], look.rim[4]);
    hemi.color.setHex(look.hemi[0]);
    hemi.groundColor.setHex(look.hemi[1]);
    hemi.intensity = look.hemi[2];
    scene.environment = environments[id];
    scene.environmentIntensity = look.envIntensity;
  }

  renderer.getSize(size);
  aspect = size.x / Math.max(1, size.y);
  layout(aspect);
  apply('mars');

  return {
    root,
    get current() {
      return current;
    },
    setWorld(id, immediate = false) {
      current = WORLDS[id];
      if (immediate) {
        wipe = -1;
        transition.mesh.visible = false;
        apply(id);
        return;
      }
      if (id === shown && wipe < 0) return;
      // Restarting mid-wipe continues from the current cover amount.
      wipe = wipe < 0 ? 0 : wipe > 1 ? 2 - wipe : wipe;
      const [r, g, b, dust] = LOOKS[id].wipe;
      transition.uniforms.uColor.value.set(r, g, b);
      transition.uniforms.uDust.value = dust;
      transition.mesh.visible = true;
    },
    update(dt, elapsed) {
      renderer.getSize(size);
      const a = size.x / Math.max(1, size.y);
      if (a !== aspect) layout((aspect = a));
      const scale = size.y * renderer.getPixelRatio() * 1.74;
      for (let i = 0; i < dusts.length; i++) {
        const u = dusts[i].material.uniforms;
        u.uTime.value = elapsed;
        u.uScale.value = scale;
      }
      for (let i = 0; i < skies.length; i++) skies[i].material.uniforms.uTime.value = elapsed;
      station.arrays[0].rotation.y = -0.5 + Math.sin(elapsed * 0.12) * 0.18;
      if (wipe >= 0) {
        // Never skip past the fully covered frame, even after a long stall.
        const before = wipe;
        wipe += Math.min(dt, 0.05) / TRANSITION_HALF;
        if (before < 1 && wipe >= 1) {
          wipe = 1;
          apply(current.id);
        } else if (before === 1 && shown !== current.id) apply(current.id);
        transition.uniforms.uT.value = wipe;
        if (wipe >= 2) {
          wipe = -1;
          transition.mesh.visible = false;
        }
      }
    },
    dispose() {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
            m.dispose();
          }
        }
      });
      key.shadow.dispose();
      noise.dispose();
      earth.dispose();
      for (const id of WORLD_ORDER) environments[id].dispose();
      scene.environment = null;
      scene.fog = null;
    },
  };
}
