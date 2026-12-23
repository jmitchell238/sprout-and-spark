import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { rulesFromData } from '../src/sim/rules';
import { playToEgg } from './helpers/full-bot';
import { median } from './helpers/pacing-bot';

/** The whole of a world, played by the simulated player. Targets: docs/superpowers/specs/2026-12-22-big-plan.md (starters). */
const data = loadGameData();

for (const world of data.worlds.map((_, i) => i + 1)) {
  describe(`world ${world}, from an empty board to the rainbow egg`, () => {
    // He brings the baby giants of the worlds before, as a real player does.
    const babies = data.worlds.slice(0, world - 1).map((w) => w.unlockGiant!);
    const runs = Array.from({ length: 9 }, (_, i) => playToEgg(i + 1, rulesFromData(data, world), 20000, 0, babies));
    const minutes = (key: string): number => median(runs.map((r) => r.at[key] ?? Infinity));
    const edge = (from: number, to: number): number => median(runs.flatMap((r) => Object.entries(r.edge).filter(([level]) => Number(level) >= from && Number(level) <= to).map(([, x]) => x)));

    it('every run gets there', () => {
      for (const r of runs) expect(r.at.egg).toBeDefined();
    });
    it('has something new at least every 5 minutes', () => {
      expect(median(runs.map((r) => r.longestGap))).toBeLessThanOrEqual(5);
    });
    it.runIf(world > 1)('the first giant takes a while', () => {
      expect(minutes('giant')).toBeGreaterThanOrEqual(12);
    });
    // Snowy Peaks, measured 2026-12-23: with Baby Thumpadon's two eggs a tap, 15 of 48 fill the board with mixes and wait over
    // an hour (this player never uses the full-board rescue). Baby Frostadon's matching eggs end that from Crystal Cave on.
    (world === 2 ? it.fails : it.runIf(world > 2))('nobody waits over 45 minutes for the first giant', () => {
      expect(Math.max(...runs.map((r) => r.at.giant ?? Infinity))).toBeLessThanOrEqual(45);
    });
    it('friends have wishes come true all along', () => {
      expect(median(runs.map((r) => r.requestsDone))).toBeGreaterThan(20);
    });
    // Measured 2026-12-22: the egg after about 30 minutes, the first giant after 8: creatures level up too fast for it.
    it.fails('takes 45 to 75 minutes of nonstop tapping', () => {
      expect(minutes('egg')).toBeGreaterThanOrEqual(45);
      expect(minutes('egg')).toBeLessThanOrEqual(75);
    });
    it('fights are fair: 1 to 4 times the enemy (in a later world once the enemies have grown into it)', () => {
      const spans = world === 1 ? [[4, 9], [10, 20], [21, 30], [31, 40], [41, 50]] : [[21, 30], [31, 40], [41, 50]];
      for (const [from, to] of spans) {
        expect(edge(from!, to!), `levels ${from} to ${to}`).toBeGreaterThanOrEqual(1);
        expect(edge(from!, to!), `levels ${from} to ${to}`).toBeLessThanOrEqual(4);
      }
    });
    it('nobody is stuck: never more than 6 losses in a row', () => {
      expect(Math.max(...runs.map((r) => r.worstStreak))).toBeLessThanOrEqual(6);
    });
  });
}
