/** The Big Hatch as it changes a save (docs/superpowers/specs/2026-12-22-big-hatch-design.md). Pure. */
import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { createBoard } from '../sim/board';
import { giantsUnlocked } from '../sim/fight';
import { rulesFromData } from '../sim/rules';
import type { SaveData } from './types';

/** True when the rainbow egg stands by the board: this world's giant found, far enough in the fights, and a world to go to. */
export function eggReady(save: SaveData, data: GameData): boolean {
  return save.world < data.worlds.length && save.fightLevel > data.hatch.eggAbove && giantsUnlocked(save.found, rulesFromData(data, save.world));
}

/** The baby giant this world's rainbow egg brings. */
export function buddyFor(data: GameData, world: number): string {
  return worldView(data, world).secret.unlock;
}

/** Baby Thumpadon's power: every egg tap hatches two eggs when there is room. */
export function hatchesTwo(save: SaveData): boolean {
  return save.buddies.includes('thumpadon');
}

/** Baby Frostadon's power: when no two creatures on the board match, the next egg is the partner of one of them. */
export function bringsMatch(save: SaveData): boolean {
  return save.buddies.includes('thumpadon_frost');
}

/**
 * The save after the Big Hatch, or null when the egg is not there. Everything he found, his giants' Mega levels, stars and
 * lucky eggs stay; the board, levels, coins and fights start again in the next world.
 */
export function bigHatch(save: SaveData, data: GameData): SaveData | null {
  if (!eggReady(save, data)) return null;
  const world = save.world + 1;
  const { cols, rows } = worldView(data, world).board.start;
  return {
    ...save,
    world,
    worldsSeen: Math.max(save.worldsSeen, world),
    hatches: save.hatches + 1,
    buddies: [...new Set([...save.buddies, buddyFor(data, save.world)])],
    board: createBoard(cols, rows),
    best: {},
    fightLevel: 1,
    losses: 0,
    coins: 0,
    requests: [null, null, null],
  };
}
