import type { GameData } from '../data/schema';
import type { Rules } from './board';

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
export interface FightRules extends Rules {
  powerPerLevel: number;
  strengthMultiplier: number;
  /** Hybrid power is this times an element creature of the same level. */
  hybridPowerFactor: number;
  /** element id -> the element id it is strong against. */
  beats: Record<string, string>;
  fight: {
    fightSeconds: number;
    endless: { repeatLast: number; powerBonusPerLevel: number };
    levels: FightLevelDef[];
  };
}

/** Turn the loaded data files into the Rules the board and the fights use. */
export function rulesFromData(data: GameData): FightRules {
  const beats: Record<string, string> = {};
  for (const e of data.elements.elements) beats[e.id] = e.beats;
  // The data stores a level-1 hybrid power (1.5) next to a level-1 element power (1); the ratio is the factor.
  const hybrid = data.creatures.hybrids[0];
  const base = data.creatures.creatures.find((c) => c.level === 1)?.power ?? 1;
  return {
    maxLevel: data.elements.maxLevel,
    mixes: data.mixes.mixes,
    graduate: { stars: data.board.graduate.stars, luckyEggs: data.board.graduate.luckyEggs },
    egg: {
      levelBelowBest: data.eggs.levelBelowBest,
      minLevel: data.eggs.minLevel,
      luckyChance: data.eggs.luckyChance,
      luckyLevelBonus: data.eggs.luckyLevelBonus,
      elements: data.elements.elements.map((e) => ({ id: e.id, weight: data.eggs.elementWeights[e.id] ?? 0 })),
    },
    powerPerLevel: data.elements.powerPerLevel,
    strengthMultiplier: data.elements.strengthMultiplier,
    hybridPowerFactor: hybrid && hybrid.level === 1 ? hybrid.power / base : HYBRID_POWER_FACTOR,
    beats,
    fight: {
      fightSeconds: data.fights.fightSeconds,
      endless: data.fights.endless,
      levels: data.fights.fights,
    },
  };
}
