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
  for (const key of [...allArtKeys(), ...EXTRA_PROPS]) scene.load.image(PREFIX + key, `${base}${key}.png`);
  const bg = `${import.meta.env.BASE_URL}assets/bg/`;
  for (const name of BACKGROUNDS) scene.load.image(`bg:${name}`, `${bg}${name}.jpg`);
}

/** Painted props for the board's book and map buttons (kept apart from the creature key list). */
const EXTRA_PROPS = ['book', 'map'];
/** Painted full-screen backgrounds, loaded as `bg:<name>`. */
const BACKGROUNDS = ['board', 'map'];

/** A painted background cover-fitted to the whole `w` x `h` world (centered, fills both ways), or null when art is off or missing. Re-call `fitBackground` on resize. */
export function makeBackground(scene: Phaser.Scene, name: string, w: number, h: number): Phaser.GameObjects.Image | null {
  const key = `bg:${name}`;
  if (!ART_ENABLED || !scene.textures.exists(key)) return null;
  const img = scene.add.image(0, 0, key);
  fitBackground(img, w, h);
  return img;
}

/** Cover-fit an already made background image to a `w` x `h` world, centered. */
export function fitBackground(img: Phaser.GameObjects.Image, w: number, h: number): void {
  const scale = Math.max(w / img.width, h / img.height);
  img.setScale(scale).setPosition(w / 2, h / 2);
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

/** Texture key for a prop (`egg`, `egg_lucky`, `sword`, `book`, `map`), or null. */
export function propTexture(name: string, scene: Phaser.Scene): string | null {
  return texture(name, scene);
}
