import type { GameData } from '../data/schema';
import type { Rules } from './board';

/** Turn the loaded data files into the Rules the board uses. */
export function rulesFromData(data: GameData): Rules {
  return {
    maxLevel: data.elements.maxLevel,
    mixes: data.mixes.mixes,
    egg: {
      levelBelowBest: data.eggs.levelBelowBest,
      minLevel: data.eggs.minLevel,
      luckyChance: data.eggs.luckyChance,
      luckyLevelBonus: data.eggs.luckyLevelBonus,
      elements: data.elements.elements.map((e) => ({ id: e.id, weight: data.eggs.elementWeights[e.id] ?? 0 })),
    },
  };
}
