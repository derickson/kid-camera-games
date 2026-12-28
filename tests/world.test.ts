import { describe, expect, it } from 'vitest';
import { nextWorldId, WORLDS, WORLD_ORDER } from '../src/world/info';
import { fbm, marsHeight, moonHeight, noise3 } from '../src/world/noise';

describe('worlds', () => {
  it('cycle through all three', () => {
    expect(WORLD_ORDER.map(nextWorldId)).toEqual(['moon', 'orbit', 'mars']);
    for (const id of WORLD_ORDER) expect(WORLDS[id].id).toBe(id);
  });

  it('keep the floor at y = 0 everywhere the astronaut can stand', () => {
    for (const height of [marsHeight, moonHeight]) {
      for (let x = -1.6; x <= 1.6; x += 0.2) {
        for (let z = -1; z <= 1; z += 0.2) expect(Math.abs(height(x, z))).toBeLessThan(0.02);
      }
    }
  });

  it('keep terrain below the camera between it and the stage', () => {
    for (const height of [marsHeight, moonHeight]) {
      for (let x = -3; x <= 3; x += 0.5) {
        for (let z = 0; z <= 6; z += 0.5) expect(height(x, z)).toBeLessThan(0.6);
      }
    }
  });

  it('use deterministic, tileable noise', () => {
    expect(noise3(1.3, 2.7, 0.4)).toBe(noise3(1.3, 2.7, 0.4));
    expect(fbm(0.3, 0.6, 0, 4, 8)).toBeCloseTo(fbm(8.3, 0.6, 0, 4, 8), 10);
  });
});
