import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import type { Rules, SellRules } from './board';
import type { RequestRules } from './requests';
import type { ShopRules } from './shop';

/** Starter - James to approve, from GAME_SPEC §2 (used only if the data has no hybrid to read it from). */
export const HYBRID_POWER_FACTOR = 1.5;

export interface FightEnemyDef {
  element: string;
  level: number;
  /** Marks the boss in a team of many. When any enemy has it, the level's powerMultiplier applies only to those enemies. */
  boss?: boolean;
}

export interface FightLevelDef {
  level: number;
  boss: boolean;
  powerMultiplier: number;
  enemies: FightEnemyDef[];
}

/** Everything the board needs, plus what a fight needs. Still read straight from the loaded data. */
export interface CoinRules {
  fightWin: { base: number; perFightLevel: number };
  bossMultiplier: number;
  fightLoss: number;
}

export interface FightRules extends Rules {
  sell: SellRules;
  coins: CoinRules;
  shop: ShopRules;
  requests: RequestRules;
  /** Extra lucky eggs for every finished wish, with Baby Volcadon (data/hatch.json). */
  buddyWishEggs: number;
  /** The player's creatures fight this many times harder in this world. */
  playerStrength: number;
  powerPerLevel: number;
  strengthMultiplier: number;
  /** Hybrid power is this times an element creature of the same level. */
  hybridPowerFactor: number;
  /** The board's size by fight level (data/board.json). The enemy board has the same shape. */
  grid: { start: { cols: number; rows: number }; growth: { atFightLevel: number; cols: number; rows: number }[] };
  /** element id -> the element id it is strong against. */
  beats: Record<string, string>;
  fight: {
    fightSeconds: number;
    endless: { repeatLast: number; growthPerLevel: number; bossMultiplier: number };
    levels: FightLevelDef[];
    /** Enemy strength by fight level (data/fightcurve.json). Without it the hand-made teams and `endless` decide. */
    curve?: { boss: number; easierPerLoss: number; easiest: number; points: [number, number][] };
    /** Set by `afterLosses`: the share of its strength a team has now. */
    mercy?: number;
    /** This world's enemies, once they have grown into it (GROWN_LEVEL). */
    enemyStrength?: number;
  };
}

/** Turn the loaded data files into the Rules the board and the fights use, for one world. */
export function rulesFromData(from: GameData, world: number = from.world): FightRules {
  const data = worldView(from, world);
  const beats: Record<string, string> = {};
  for (const e of data.elements.elements) beats[e.id] = e.beats;
  // The data stores a level-1 hybrid power (1.5) next to a level-1 element power (1); the ratio is the factor.
  const hybrid = data.creatures.hybrids[0];
  const base = data.creatures.creatures.find((c) => c.level === 1)?.power ?? 1;
  const here = data.worlds[data.world - 1]!;
  return {
    maxLevel: data.elements.maxLevel,
    mixes: data.mixes.mixes,
    champion: { powerMultiplier: data.board.champion.powerMultiplier },
    egg: {
      levelBelowBest: data.eggs.levelBelowBest,
      topLevel: data.eggs.topLevel,
      ...(here.eggs ? { mix: here.eggs } : {}),
      minLevel: data.eggs.minLevel,
      luckyChance: data.eggs.luckyChance,
      luckyLevelBonus: data.eggs.luckyLevelBonus,
      elements: data.elements.elements.map((e) => ({ id: e.id, weight: data.eggs.elementWeights[e.id] ?? 0 })),
    },
    secret: data.secret,
    sell: data.coins.sell,
    coins: { fightWin: data.coins.fightWin, bossMultiplier: data.coins.bossMultiplier, fightLoss: data.coins.fightLoss },
    shop: { creatureMultiplier: data.shop.creatureMultiplier },
    requests: data.requests,
    buddyWishEggs: data.hatch.buddyWishEggs,
    grid: { start: data.board.start, growth: data.board.growth },
    playerStrength: data.worlds[data.world - 1]!.strength,
    powerPerLevel: data.elements.powerPerLevel,
    strengthMultiplier: data.elements.strengthMultiplier,
    hybridPowerFactor: hybrid && hybrid.level === 1 ? hybrid.power / base : HYBRID_POWER_FACTOR,
    beats,
    fight: {
      fightSeconds: data.fights.fightSeconds,
      endless: data.fights.endless,
      levels: data.fights.fights,
      curve: here.curve === 1 ? data.curve : { ...data.curve, points: data.curve.points.map(([level, power], i) => [level, i < 2 ? power : Math.round(power * here.curve)]) },
      enemyStrength: data.worlds[data.world - 1]!.enemies,
    },
  };
}

/** The rules for a player who has just lost `losses` times in a row at his fight level: that team is a little weaker each time. */
export function afterLosses(rules: FightRules, losses: number): FightRules {
  const { curve } = rules.fight;
  if (!curve) return rules;
  const mercy = Math.max(curve.easiest, 1 - curve.easierPerLoss * losses);
  return mercy === (rules.fight.mercy ?? 1) ? rules : { ...rules, fight: { ...rules.fight, mercy } };
}

/** Coins for a finished fight: a win pays base + perFightLevel x level (times the boss multiplier for a boss fight); a loss pays a small flat amount. */
export function fightCoins(result: 'win' | 'tooWeak', fightLevel: number, boss: boolean, rules: FightRules, giant = false): number {
  if (result !== 'win') return rules.coins.fightLoss;
  const pay = rules.coins.fightWin.base + rules.coins.fightWin.perFightLevel * fightLevel;
  const won = Math.round(boss ? pay * rules.coins.bossMultiplier : pay);
  // A giant boss pays several times a normal boss.
  return giant ? won * (rules.secret?.bosses.coins ?? 1) : won;
}
