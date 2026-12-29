import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { FightCurveFileSchema } from '../src/data/schema';
import { migrateSave } from '../src/save/types';
import { createBoard, gridForFightLevel } from '../src/sim/board';
import { curveTarget, enemyStrength, enemyTeamFor, simulateFight } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { afterLosses, rulesFromData } from '../src/sim/rules';

const data = loadGameData();
// The curve as written in data/fightcurve.json (each world then scales it).
const meadow = rulesFromData(data);
const rules = { ...meadow, fight: { ...meadow.fight, curve: data.curve } };
const { points, boss, easierPerLoss, easiest } = data.curve;

describe('enemy strength follows the curve', () => {
  it('hits every point, with bosses above it, and leaves the first fights alone', () => {
    for (const [level, power] of points) expect(enemyStrength(level, rules)).toBeCloseTo(level % 10 === 0 ? power * boss : power, 3);
    for (const level of [1, 2, 3]) {
      expect(curveTarget(level, rules)).toBeNull();
      expect(enemyStrength(level, rules)).toBe(12);
    }
  });
  it('normal levels never get easier, and never jump more than 2.5 times', () => {
    let last = 0;
    for (let level = 4; level <= 400; level++) {
      const now = curveTarget(level, rules)!;
      expect(now).toBeGreaterThan(last);
      if (last > 0) expect(now / last).toBeLessThan(2.5);
      last = now;
    }
  });
  it('every team has one enemy per cell at honest levels', () => {
    for (let level = 1; level <= 400; level++) {
      const { cols, rows } = gridForFightLevel(rules.grid.start, rules.grid.growth, level);
      const team = enemyTeamFor(level, rules);
      expect(team.enemies).toHaveLength(cols * rows);
      expect(team.enemies.every((e) => e.level >= 1 && e.level <= 10 && Number.isFinite(e.power) && e.power > 0)).toBe(true);
    }
  });
  it('rejects a curve that falls', () => {
    expect(FightCurveFileSchema.safeParse(data.curve).success).toBe(true);
    expect(FightCurveFileSchema.safeParse({ ...data.curve, points: [[4, 40], [6, 30]] }).success).toBe(false);
    expect(FightCurveFileSchema.safeParse({ ...data.curve, points: [[4, 40], [4, 50]] }).success).toBe(false);
  });
});

describe('every loss makes that fight easier', () => {
  it('a little each time, for normal teams, bosses and giants, never below the floor; a win puts it back', () => {
    for (const [level, giants] of [[15, false], [20, false], [40, true]] as const) {
      const full = enemyStrength(level, rules, giants);
      expect(enemyStrength(level, afterLosses(rules, 0), giants)).toBe(full);
      expect(enemyStrength(level, afterLosses(rules, 1), giants)).toBeCloseTo(full * (1 - easierPerLoss), 3);
      expect(enemyStrength(level, afterLosses(rules, 3), giants)).toBeCloseTo(full * (1 - 3 * easierPerLoss), 3);
      expect(enemyStrength(level, afterLosses(rules, 500), giants)).toBeCloseTo(full * easiest, 3);
      expect(enemyStrength(level, afterLosses(afterLosses(rules, 4), 0), giants)).toBe(full);
    }
  });
  it('lets even a weak little team through any normal fight up to level 100 within 10 losses', () => {
    const team = createBoard(4, 4);
    team.cells = team.cells.map((_, i) => ({ kind: ['fire', 'water', 'earth', 'air'][i % 4]!, level: 8 }));
    for (const level of [15, 45, 75, 99]) {
      let losses = 0;
      while (losses < 50 && simulateFight(team, level, mulberry32(losses + 1), afterLosses(rules, losses)).result !== 'win') losses++;
      expect(losses, `level ${level}`).toBeLessThanOrEqual(10);
    }
  });
  it('is kept in the save; an old or broken save has none', () => {
    expect(migrateSave({ losses: 3 })!.losses).toBe(3);
    expect(migrateSave({})!.losses).toBe(0);
    expect(migrateSave({ losses: -1 })!.losses).toBe(0);
  });
});
