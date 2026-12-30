/** The Big Hatch as it changes a save (docs/superpowers/specs/2026-12-22-big-hatch-design.md). Pure. */
import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { createBoard } from '../sim/board';
import { giantsUnlocked } from '../sim/fight';
import { rulesFromData, type FightRules } from '../sim/rules';
import { placeOf } from './places';
import type { SaveData } from './types';

/** True when the rainbow egg stands by the board: this world's giant found, far enough in the fights, and a world to go to. */
export function eggReady(save: SaveData, data: GameData): boolean {
  // Only in the furthest world he has reached: going back to an earlier one never hatches him forward again.
  return save.world >= save.worldsSeen && save.world < data.worlds.length && save.fightLevel > data.hatch.eggAbove && giantsUnlocked(save.found, rulesFromData(data, save.world));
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

/** Baby Gemadon's power: he digs up a few extra coins after every win. */
export function extraCoins(save: SaveData, data: GameData, earned: number): number {
  return save.buddies.includes('thumpadon_crystal') ? Math.round(earned * data.hatch.buddyCoins) : 0;
}

/** Baby Marsadon's power: the extra coins a beaten boss pays on top of what was earned. */
export function bossCoins(save: SaveData, data: GameData, boss: boolean, earned: number): number {
  return boss && save.buddies.includes('thumpadon_mars') ? Math.round(earned * (data.hatch.buddyBoss - 1)) : 0;
}

/** Baby Lunadon's power: a beaten boss leaves a lucky egg for the next egg tap. */
export function bossEggs(save: SaveData, boss: boolean): number {
  return boss && save.buddies.includes('thumpadon_moon') ? 1 : 0;
}

/** Baby Cosmodon's power: the share of every enemy's full health his stomp takes at the start of a fight (0 without him). */
export function fightStomp(save: SaveData, data: GameData): number {
  return save.buddies.includes('thumpadon_star') ? data.hatch.buddyStomp : 0;
}

/** Baby Robodon's power: more eggs are lucky ones (from the egg button and the shop). The rules as they are without him. */
export function luckyRules(rules: FightRules, save: SaveData, data: GameData): FightRules {
  if (!save.buddies.includes('thumpadon_robot')) return rules;
  return { ...rules, egg: { ...rules.egg, luckyChance: Math.min(1, rules.egg.luckyChance + data.hatch.buddyLuck) } };
}

/** Baby Sugadon's power: everything in the shop costs less. The rules as they are without him. */
export function saleRules(rules: FightRules, save: SaveData, data: GameData): FightRules {
  if (!save.buddies.includes('thumpadon_candy')) return rules;
  return { ...rules, shop: { ...rules.shop, creatureMultiplier: rules.shop.creatureMultiplier * (1 - data.hatch.buddySale) } };
}

/** Baby Astrodon's power: the coins a sold creature pays. */
export function sellCoins(save: SaveData, data: GameData, coins: number): number {
  return save.buddies.includes('thumpadon_space') ? Math.round(coins * data.hatch.buddySell) : coins;
}

/** Baby Solardon's power: every third fight level won leaves a lucky egg. */
export function levelEggs(save: SaveData, data: GameData, level: number): number {
  return save.buddies.includes('thumpadon_sun') && level % data.hatch.buddyEvery === 0 ? 1 : 0;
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
    places: { ...save.places, [save.world]: placeOf(save) },
  };
}
