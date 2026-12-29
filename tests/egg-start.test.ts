/** James, 2026-12-29: on a new world, eggs gave level 2 and 3 creatures before he had ever had a level 1 of that type. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { createBoard, savedLucky, spawnEggs } from '../src/sim/board';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const hatched = (world: number, best: Record<string, number>, saved: number): number[] => {
  const rules = rulesFromData(data, world);
  const rng = mulberry32(7);
  return Array.from({ length: 200 }, () => {
    const ev = spawnEggs(createBoard(4, 4), rng, best, rules, saved).events[0]!;
    return ev.type === 'hatch' ? ev.level : 0;
  });
};

describe('eggs on a new world', () => {
  it('start at level 1, lucky ones and saved lucky eggs too', () => {
    for (let world = 2; world <= data.worlds.length; world++) {
      expect(new Set(hatched(world, {}, 0)), `world ${world}`).toEqual(new Set([1]));
      expect(new Set(hatched(world, {}, 5)), `world ${world}, saved`).toEqual(new Set([1]));
    }
  });
  it('are never above what he has made of that element here', () => {
    const best = Object.fromEntries(rulesFromData(data, 9).egg.elements.map((e) => [e.id, 4]));
    expect(Math.max(...hatched(9, best, 5))).toBe(4);
    expect(Math.min(...hatched(9, best, 0))).toBe(1);
  });
  it('keep his saved lucky eggs until they can help', () => {
    const rules = rulesFromData(data, 9);
    const ready = Object.fromEntries(rules.egg.elements.map((e) => [e.id, 2]));
    expect(savedLucky(5, {}, rules)).toBe(0);
    expect(savedLucky(5, { fire: 4 }, rules)).toBe(0);
    expect(savedLucky(5, ready, rules)).toBe(5);
    expect(savedLucky(5, {}, rulesFromData(data, 1))).toBe(5);
  });
  it('leave the Meadow as it was', () => expect(Math.max(...hatched(1, {}, 1))).toBe(2));
});
