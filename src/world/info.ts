import type { WorldId, WorldInfo } from '../types';

export const WORLD_ORDER: readonly WorldId[] = ['mars', 'moon', 'orbit'];

export const WORLDS: Record<WorldId, WorldInfo> = {
  mars: { id: 'mars', nameEn: 'Mars', nameEs: 'Marte', accent: 0xe8492b, gravity: 3.71 },
  moon: { id: 'moon', nameEn: 'Moon', nameEs: 'Luna', accent: 0x4d8dff, gravity: 1.62 },
  orbit: { id: 'orbit', nameEn: 'Space Station', nameEs: 'Estación Espacial', accent: 0x18c9b0, gravity: 0 },
};

export function nextWorldId(id: WorldId): WorldId {
  return WORLD_ORDER[(WORLD_ORDER.indexOf(id) + 1) % WORLD_ORDER.length];
}
