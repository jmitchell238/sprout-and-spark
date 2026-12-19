/**
 * Painted creature art: loading and texture lookup. If the art is switched off (`?art=0`) or a picture is missing or
 * failed to load, every helper returns null and the scenes draw their placeholder shapes instead.
 */
import type Phaser from 'phaser';
import { allArtKeys, artKey, ART_HYBRIDS } from './artKey';

/** True by default; `?art=0` in the page address turns the painted art off (placeholder shapes only). */
export const ART_ENABLED: boolean = (() => {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('art') !== '0';
  } catch {
    return true;
  }
})();

const PREFIX = 'cr:';

/** Queue every picture for loading. A file that fails to load is skipped quietly (placeholder shapes show instead). */
export function preloadArt(scene: Phaser.Scene): void {
  if (!ART_ENABLED) return;
  const base = `${import.meta.env.BASE_URL}assets/creatures/`;
  scene.load.on('loaderror', () => undefined);
  for (const key of allArtKeys()) scene.load.image(PREFIX + key, `${base}${key}.png`);
}

function texture(key: string | null, scene: Phaser.Scene): string | null {
  if (!ART_ENABLED || !key) return null;
  const full = PREFIX + key;
  return scene.textures.exists(full) ? full : null;
}

/** Texture key for a creature, or null when the art is off or that picture is not loaded. */
export function creatureTexture(kind: string, level: number, scene: Phaser.Scene): string | null {
  return texture(artKey(kind, level, ART_HYBRIDS), scene);
}

/** Texture key for a prop (`egg`, `egg_lucky`, `sword`), or null. */
export function propTexture(name: string, scene: Phaser.Scene): string | null {
  return texture(name, scene);
}
