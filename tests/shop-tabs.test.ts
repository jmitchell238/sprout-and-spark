import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { cardStates, shopSlots, shopTabKinds } from '../src/render/shopVisit';
import { rulesFromData } from '../src/sim/rules';
import { forSaleKeys, shopShelves } from '../src/sim/shop';

const rules = { ...rulesFromData(loadGameData()), shop: { creatureMultiplier: 3 } };
const mix = rules.mixes[0]!;

describe('shopTabKinds', () => {
  it('always has the four elements, and a mix once any level of it is found', () => {
    const elements = rules.egg.elements.map((e) => e.id);
    expect(shopTabKinds([], rules)).toEqual(elements);
    // Found but not yet for sale still gets its tab.
    expect(shopTabKinds([`${mix.result}:7`], rules)).toEqual([...elements, mix.result]);
  });
  it('skips kinds this world does not have', () => {
    expect(shopTabKinds(['nothing:1'], rules)).toHaveLength(rules.egg.elements.length);
  });
});

describe('shopSlots', () => {
  const found = ['fire:1', 'fire:2', 'fire:5'];
  const best = { fire: 5 };
  const states = cardStates(shopShelves(forSaleKeys(found, best, rules), best, rules), 1000);

  it('an element shows its egg then every level, priced only when for sale', () => {
    const slots = shopSlots('fire', states, found, rules);
    expect(slots).toHaveLength(rules.maxLevel + 1);
    expect(slots[0]!.level).toBeNull();
    expect(slots[0]!.state?.key).toBe('egg:fire');
    expect(slots[1]!.state?.key).toBe('fire:1');
    expect(slots[2]!.state?.key).toBe('fire:2');
    // Found, but too close to his best to be sold.
    expect(slots[5]).toEqual({ slot: 5, level: 5, state: null, found: true });
    expect(slots[9]).toEqual({ slot: 9, level: 9, state: null, found: false });
  });
  it('a mix has no egg: each level keeps the same place as on an element', () => {
    const slots = shopSlots(mix.result, states, [`${mix.result}:3`], rules);
    expect(slots).toHaveLength(rules.maxLevel);
    expect(slots[0]).toEqual({ slot: 1, level: 1, state: null, found: false });
    expect(slots[2]).toEqual({ slot: 3, level: 3, state: null, found: true });
  });
});
