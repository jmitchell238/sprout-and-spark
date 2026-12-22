import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { rulesFromData } from '../src/sim/rules';
import { playToEgg } from './helpers/full-bot';
import { median } from './helpers/pacing-bot';

/** The whole of a world, played by the simulated player. Targets: docs/superpowers/specs/2026-12-22-big-plan.md (starters). */
const data = loadGameData();

for (const world of data.worlds.map((_, i) => i + 1)) {
  describe(`world ${world}, from an empty board to the rainbow egg`, () => {
    const runs = Array.from({ length: 9 }, (_, i) => playToEgg(i + 1, rulesFromData(data, world)));
    const minutes = (key: string): number => median(runs.map((r) => r.at[key] ?? Infinity));
    const edge = (from: number, to: number): number => median(runs.flatMap((r) => Object.entries(r.edge).filter(([level]) => Number(level) >= from && Number(level) <= to).map(([, x]) => x)));

    it('every run gets there', () => {
      for (const r of runs) expect(r.at.egg).toBeDefined();
    });
    it('has something new at least every 5 minutes', () => {
      expect(median(runs.map((r) => r.longestGap))).toBeLessThanOrEqual(5);
    });
    it('friends have wishes come true all along', () => {
      expect(median(runs.map((r) => r.requestsDone))).toBeGreaterThan(20);
    });
    // Measured 2026-12-22: the egg after 29 minutes, the first giant after 8. Waits for fair fights (ss-bqp.7).
    it.fails('takes 45 to 75 minutes of nonstop tapping', () => {
      expect(minutes('egg')).toBeGreaterThanOrEqual(45);
      expect(minutes('egg')).toBeLessThanOrEqual(75);
    });
    // Measured 2026-12-22: 180 times the enemy at levels 10 to 20, 13 times at 30 to 50. Waits for fair fights (ss-bqp.7).
    it.fails('his team is 1 to 2.5 times the enemy, not far more', () => {
      for (const [from, to] of [[10, 20], [21, 30], [31, 40], [41, 50]] as const) expect(edge(from, to)).toBeLessThanOrEqual(2.5);
    });
  });
}
