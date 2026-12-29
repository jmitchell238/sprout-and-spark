/**
 * Painted creature art: loading and texture lookup. If the art is switched off (`?art=0`) or a picture is missing or
 * failed to load, every helper returns null and the scenes draw their placeholder shapes instead.
 */
import type Phaser from 'phaser';
import { allMonsterDefs } from './anim/monsterDefs';
import { allArtKeys, artKey, ART_HYBRIDS } from './artKey';
import { laterGiants, worldArt } from './worldArt';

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
  // A later world's own giant waits for preloadWorldArt.
  const later = new Set(laterGiants());
  for (const key of [...allArtKeys(), ...EXTRA_PROPS]) if (!later.has(key)) scene.load.image(PREFIX + key, `${base}${key}.png`);
  for (const def of allMonsterDefs()) if (!later.has(def.id)) loadMonster(scene, def);
  const bg = `${import.meta.env.BASE_URL}assets/bg/`;
  for (const name of BACKGROUNDS) scene.load.image(`bg:${name}`, `${bg}${name}.jpg`);
  const ui = `${import.meta.env.BASE_URL}assets/ui/`;
  for (const name of UI_PIECES) scene.load.image(`ui:${name}`, `${ui}${name}.png`);
}

function loadMonster(scene: Phaser.Scene, { id, key }: { id: string; key: string }): void {
  const anim = `${import.meta.env.BASE_URL}assets/anim/`;
  if (!scene.textures.exists(key)) scene.load.atlas(key, `${anim}${id}.png`, `${anim}${id}.json`);
  // The crystal glow layer (tools/cut-mega-glow.py): half size, same frame layout as the sheet.
  if (!scene.textures.exists(`${key}_glow`)) scene.load.image(`${key}_glow`, `${anim}${id}_glow.png`);
}

/**
 * Queue the pictures that only `world` uses (see worldArt.ts), for a scene's preload. What is already loaded is skipped,
 * so after the first time this costs nothing.
 */
export function preloadWorldArt(scene: Phaser.Scene, world: number): void {
  if (!ART_ENABLED) return;
  const { backgrounds, ui, giants, babies } = worldArt(world);
  if (backgrounds.length + ui.length + giants.length === 0) return;
  const root = `${import.meta.env.BASE_URL}assets/`;
  scene.load.on('loaderror', () => undefined);
  const image = (key: string, path: string): void => {
    if (!scene.textures.exists(key)) scene.load.image(key, root + path);
  };
  for (const name of backgrounds) image(`bg:${name}`, `bg/${name}.jpg`);
  for (const name of ui) image(`ui:${name}`, `ui/${name}.png`);
  for (const id of babies) image(PREFIX + id, `creatures/${id}.png`);
  for (const id of giants) {
    image(PREFIX + id, `creatures/${id}.png`);
    const def = allMonsterDefs().find((d) => d.id === id);
    if (def) loadMonster(scene, def);
  }
}

/** The pictures of the baby giants he has, wherever he is (in an earlier world some come from later ones). */
export function preloadBabies(scene: Phaser.Scene, ids: readonly string[]): void {
  if (!ART_ENABLED) return;
  for (const id of ids) if (!scene.textures.exists(PREFIX + id)) scene.load.image(PREFIX + id, `${import.meta.env.BASE_URL}assets/creatures/${id}.png`);
}

/** Painted board-screen pieces (wooden frame, grass tile, buttons, ribbon, shelf), loaded as `ui:<name>`. */
const UI_PIECES = ['frame', 'tile', 'button', 'nest', 'ring', 'ribbon', 'shelf', 'stand', 'stand_enemy', 'banner', 'pot', 'stall', 'swords', 'fast1', 'fast', 'fast3', 'skip', 'crown', 'gift', 'egg_rainbow'];

/** Texture key of a painted UI piece, or null when art is off or the picture is missing (callers then draw their plain shapes). */
export function uiTexture(name: string, scene: Phaser.Scene): string | null {
  const key = `ui:${name}`;
  return ART_ENABLED && scene.textures.exists(key) ? key : null;
}

/** A painted UI piece as a plain image at the given size, or null when there is no art. */
export function makeUiImage(scene: Phaser.Scene, name: string, w: number, h: number): Phaser.GameObjects.Image | null {
  const key = uiTexture(name, scene);
  return key ? scene.add.image(0, 0, key).setDisplaySize(w, h) : null;
}

/**
 * A painted UI piece stretched to `w` x `h` world units by nine-slice, so its corners keep their shape. `margins` are the
 * untouched border widths in the picture's own pixels; the whole piece is drawn at `scale`. Null when there is no art.
 */
export function makeUiSlice(scene: Phaser.Scene, name: string, w: number, h: number, margins: { x: number; y: number }, scale = 1): Phaser.GameObjects.NineSlice | null {
  const key = uiTexture(name, scene);
  if (!key) return null;
  const slice = scene.add.nineslice(0, 0, key, undefined, w / scale, h / scale, margins.x, margins.x, margins.y, margins.y);
  return slice.setScale(scale);
}

/** Resize an existing nine-slice to `w` x `h` world units (same scale it was made with). */
export function sizeUiSlice(slice: Phaser.GameObjects.NineSlice, w: number, h: number, scale: number): void {
  slice.setSize(w / scale, h / scale);
}

/** Painted props for the board's book and map buttons (kept apart from the creature key list). */
const EXTRA_PROPS = ['book', 'map'];
/** Painted full-screen backgrounds, loaded as `bg:<name>`. */
const BACKGROUNDS = ['board', 'map', 'fight', 'title', 'shop'];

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
