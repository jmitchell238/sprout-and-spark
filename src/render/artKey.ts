/**
 * Pure key mapping for the painted creature art (no Phaser, so it can be tested in plain Node).
 * Files live in public/assets/creatures/<key>.png.
 */
export const ART_ELEMENTS = ['fire', 'water', 'earth', 'air'] as const;
export const ART_HYBRIDS = ['steam', 'lava', 'lightning', 'mud', 'rain_cloud', 'dust_bunny'] as const;
export const ART_PROPS = ['egg', 'egg_lucky', 'sword'] as const;
export const ART_MAX_LEVEL = 10;

/**
 * File key of the picture for a creature, or null when there is none.
 * A hybrid id gives its own picture at every level; a pure element gives `<element>_<level>` (level 1..10).
 */
export function artKey(kind: string, level: number, hybridIds: readonly string[] = ART_HYBRIDS): string | null {
  if (hybridIds.includes(kind)) return kind;
  if ((ART_ELEMENTS as readonly string[]).includes(kind) && Number.isInteger(level) && level >= 1 && level <= ART_MAX_LEVEL) return `${kind}_${level}`;
  return null;
}

/** Every key that has a picture file. */
export function allArtKeys(): string[] {
  const keys: string[] = [];
  for (const e of ART_ELEMENTS) for (let l = 1; l <= ART_MAX_LEVEL; l++) keys.push(`${e}_${l}`);
  return [...keys, ...ART_HYBRIDS, ...ART_PROPS];
}
