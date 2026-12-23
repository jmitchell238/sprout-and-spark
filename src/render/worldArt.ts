/**
 * The pictures that only one later world uses, worked out from data/worlds.json, so they are loaded only for a player who
 * can see them. World 1's pictures are all loaded at start-up. No Phaser here.
 */
import worlds from '../../data/worlds.json';

export interface WorldArt {
  /** Pictures in public/assets/bg. */
  backgrounds: string[];
  /** Pieces in public/assets/ui. */
  ui: string[];
  /** Giants only this world has: still picture, sheet and glow layer. */
  giants: string[];
  /** Giants earlier worlds keep to themselves: their babies stand by the nest here (the still picture is enough). */
  babies: string[];
}

export function worldArt(world: number): WorldArt {
  const def = worlds.worlds[world - 1];
  if (world <= 1 || !def) return { backgrounds: [], ui: [], giants: [], babies: [] };
  return {
    backgrounds: Object.values(def.backgrounds),
    ui: Object.values(def.ui),
    giants: def.unlockGiant && def.unlockGiant !== worlds.worlds[0]!.unlockGiant ? [def.unlockGiant] : [],
    babies: worlds.worlds.slice(1, world - 1).flatMap((w) => (w.unlockGiant && w.unlockGiant !== def.unlockGiant ? [w.unlockGiant] : [])),
  };
}

/** Every giant that some later world keeps to itself. */
export function laterGiants(): string[] {
  return worlds.worlds.flatMap((_, i) => worldArt(i + 1).giants);
}
