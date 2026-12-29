/** James, 2026-12-29: a plain egg must never hatch very high, and the shop is there to spend on, not to make coins from. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { saleRules, sellCoins } from '../src/save/hatch';
import { defaultSave } from '../src/save/types';
import { eggLevel, sellPrice } from '../src/sim/board';
import { rulesFromData } from '../src/sim/rules';
import { creaturePrice, forSale } from '../src/sim/shop';

const data = loadGameData();
const worlds = data.worlds.map((_, i) => i + 1);

describe('egg cap', () => {
  it('a plain egg is level 5 at the most on every world, a lucky one 6', () => {
    for (const world of worlds) {
      const rules = rulesFromData(data, world);
      const best = Object.fromEntries(rules.egg.elements.map((e) => [e.id, 10]));
      for (const { id } of rules.egg.elements) {
        expect(eggLevel(id, best, rules, false), `world ${world} ${id}`).toBeLessThanOrEqual(5);
        expect(eggLevel(id, best, rules, true), `world ${world} ${id} lucky`).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe('the shop', () => {
  it('never pays more for a creature than it charged, with every baby helping', () => {
    const save = { ...defaultSave(), buddies: data.worlds.map((w) => w.unlockGiant!) };
    for (const world of worlds) {
      const rules = saleRules(rulesFromData(data, world), save, data);
      for (let level = 1; level <= 10; level++) {
        const paid = creaturePrice('fire', level, rules);
        expect(sellCoins(save, data, sellPrice({ kind: 'fire', level }, rules)), `level ${level}`).toBeLessThanOrEqual(paid);
      }
    }
  });
});

describe('what the shop sells', () => {
  const rules = rulesFromData(data, 9);
  it('nothing near the top of a map he has only just reached, whatever he found before', () => {
    for (let level = 1; level <= 10; level++) expect(forSale('fire', level, {}, rules), `level ${level}`).toBe(false);
  });
  it('up to two levels under his best here; a mix one under the lower of its two', () => {
    expect([forSale('fire', 6, { fire: 8 }, rules), forSale('fire', 7, { fire: 8 }, rules)]).toEqual([true, false]);
    expect([forSale('lava', 3, { fire: 9, earth: 4 }, rules), forSale('lava', 4, { fire: 9, earth: 4 }, rules)]).toEqual([true, false]);
  });
});
