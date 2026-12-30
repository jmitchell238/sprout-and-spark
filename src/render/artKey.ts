/**
 * Pure key mapping for the painted creature art (no Phaser, so it can be tested in plain Node).
 * Files live in public/assets/creatures/<key>.png.
 */
export const ART_ELEMENTS = ['fire', 'water', 'earth', 'air', 'ice', 'crystal', 'moon', 'dino', 'star', 'robot', 'candy', 'space', 'sun', 'mars', 'saturn'] as const;
export const ART_HYBRIDS = ['steam', 'lava', 'lightning', 'mud', 'rain_cloud', 'dust_bunny', 'slush', 'yeti', 'aurora', 'opal', 'pearl', 'glimmer', 'lantern', 'mooncroc', 'mushroom', 'spino', 'fossil', 'ptero', 'comet', 'jellystar', 'pegastar', 'rocket', 'subbot', 'digger', 'toffee', 'cookie', 'cotton', 'meteor', 'astroseal', 'crater', 'sunfish', 'sunflower', 'flare', 'rover', 'martian', 'saucer', 'firering', 'geode', 'nebula'] as const;
export const ART_PROPS = ['egg', 'egg_lucky', 'sword'] as const;
export const ART_MAX_LEVEL = 10;
/** The hidden giant monsters (ids from data/secret.json): one picture each. */
export const ART_SECRETS = ['thumpadon', 'thumpadon_tidal', 'thumpadon_storm', 'thumpadon_grove', 'thumpadon_mist', 'thumpadon_frost', 'thumpadon_crystal', 'thumpadon_moon', 'thumpadon_dino', 'thumpadon_star', 'thumpadon_robot', 'thumpadon_candy', 'thumpadon_space', 'thumpadon_sun', 'thumpadon_mars', 'thumpadon_saturn', 'thumpadon_prism'] as const;

export const HYBRID_STAGES = 4;

/** Picture stage of a hybrid by level: 1-3 -> 1, 4-6 -> 2, 7-9 -> 3, 10 -> 4. Bad input falls back to 1; above 10 gives 4. */
export function hybridStage(level: number): number {
  if (!Number.isFinite(level) || level < 1) return 1;
  const l = Math.floor(level);
  if (l >= ART_MAX_LEVEL) return HYBRID_STAGES;
  return Math.floor((l - 1) / 3) + 1;
}

/**
 * File key of the picture for a creature, or null when there is none.
 * A hybrid id gives `<hybrid>_s<stage>` (see hybridStage); a pure element gives `<element>_<level>` (level 1..10).
 * A secret id gives itself at any level from 1 up.
 */
export function artKey(kind: string, level: number, hybridIds: readonly string[] = ART_HYBRIDS): string | null {
  if ((ART_SECRETS as readonly string[]).includes(kind)) return level >= 1 ? kind : null;
  if (hybridIds.includes(kind)) return `${kind}_s${hybridStage(level)}`;
  if ((ART_ELEMENTS as readonly string[]).includes(kind) && Number.isInteger(level) && level >= 1 && level <= ART_MAX_LEVEL) return `${kind}_${level}`;
  return null;
}

/** Every key that has a picture file. */
export function allArtKeys(): string[] {
  const keys: string[] = [];
  for (const e of ART_ELEMENTS) for (let l = 1; l <= ART_MAX_LEVEL; l++) keys.push(`${e}_${l}`);
  for (const h of ART_HYBRIDS) for (let s = 1; s <= HYBRID_STAGES; s++) keys.push(`${h}_s${s}`);
  return [...keys, ...ART_PROPS, ...ART_SECRETS];
}
