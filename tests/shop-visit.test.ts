import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { newlyFound } from '../src/render/feel';
import { cardStates, changedCards, doubleTapGuard, handOff, startVisit, visitBuy, type Visit } from '../src/render/shopVisit';
import { defaultSave, type SaveData } from '../src/save/types';
import { createBoard, emptyCount } from '../src/sim/board';
import { rulesFromData } from '../src/sim/rules';
import { shopShelves, type ShopItem } from '../src/sim/shop';

const rules = { ...rulesFromData(loadGameData()), shop: { creatureMultiplier: 2 } };
const fire1: ShopItem = { type: 'creature', kind: 'fire', level: 1, price: 2 };
const water1: ShopItem = { type: 'creature', kind: 'water', level: 1, price: 2 };
const eggFire: ShopItem = { type: 'egg', element: 'fire', price: 8 };
const noLuck = (): number => 0.99;

const visitWith = (save: Partial<SaveData>): Visit => startVisit({ ...defaultSave(), ...save }, createBoard(4, 3));
const buys = (visit: Visit, items: ShopItem[]): Visit => items.reduce((v, item) => visitBuy(v, item, noLuck, rules).visit, visit);

describe('several buys in one visit', () => {
  it('each one spends from the last and lands in the next empty cell', () => {
    const v = buys(visitWith({ coins: 20, found: ['fire:1', 'water:1'] }), [fire1, water1, fire1]);
    expect(v.save.coins).toBe(14);
    expect(v.save.board).toBe(v.board);
    expect(v.board.cells.slice(0, 4)).toEqual([{ kind: 'fire', level: 1 }, { kind: 'water', level: 1 }, { kind: 'fire', level: 1 }, null]);
    expect(v.events.map((e) => (e.type === 'hatch' ? e.index : -1))).toEqual([0, 1, 2]);
  });
  it('spending down to zero stops there', () => {
    const v = buys(visitWith({ coins: 4 }), [fire1, water1]);
    expect(v.save.coins).toBe(0);
    const again = visitBuy(v, fire1, noLuck, rules);
    expect(again.refused).toBe('poor');
    expect(again.visit).toBe(v);
  });
  it('the board filling up refuses the next one and keeps the coins', () => {
    const v = buys(visitWith({ coins: 1000 }), Array.from({ length: 12 }, () => fire1));
    expect(emptyCount(v.board)).toBe(0);
    const more = visitBuy(v, fire1, noLuck, rules);
    expect(more.refused).toBe('full');
    expect(more.visit.save.coins).toBe(976);
    expect(more.visit.events).toHaveLength(12);
  });
});

describe('handOff', () => {
  it('is nothing when nothing was bought', () => {
    expect(handOff(visitWith({ coins: 10 }))).toBeUndefined();
    expect(handOff(visitBuy(visitWith({ coins: 0 }), fire1, noLuck, rules).visit)).toBeUndefined();
  });
  it('carries every purchase and what was found before the first, so a new creature is still revealed', () => {
    // Best fire 4: the egg hatches a level 2, which is new.
    const v = buys(visitWith({ coins: 100, best: { fire: 4 }, found: ['fire:1'] }), [eggFire, eggFire, fire1]);
    const out = handOff(v)!;
    expect(out.events).toHaveLength(3);
    expect(out.foundBefore).toEqual(['fire:1']);
    expect(v.save.found).toEqual(['fire:1', 'fire:2']);
    expect(newlyFound(out.events, new Set(out.foundBefore))).toEqual([{ kind: 'fire', level: 2, index: 0 }]);
  });
});

describe('changedCards', () => {
  const states = (s: SaveData) => cardStates(shopShelves(s.found, s.best, rules), s.coins);
  const keys = (list: { key: string }[]): string[] => list.map((c) => c.key);
  it('only the cards that can no longer be paid for go grey', () => {
    const start = visitWith({ coins: 10, found: ['fire:1', 'fire:2'] });
    const after = buys(start, [{ type: 'creature', kind: 'fire', level: 2, price: 8 }]);
    const changes = changedCards(states(start.save), states(after.save));
    expect(keys(changes.regreyed)).toEqual(['fire:2']);
    expect(changes.added).toEqual([]);
    expect(changes.redrawn).toEqual([]);
  });
  it('a creature first hatched from an egg is added to its shelf', () => {
    const start = visitWith({ coins: 1000, best: { fire: 4 }, found: ['fire:1'] });
    const after = buys(start, [eggFire]);
    const changes = changedCards(states(start.save), states(after.save));
    expect(keys(changes.added)).toEqual(['fire:2']);
    expect(changes.redrawn).toEqual([]);
    expect(changes.regreyed).toEqual([]);
  });
  it('an egg is drawn again only when its level or price really changes', () => {
    const start = visitWith({ coins: 1000, best: { fire: 4 } });
    // A lucky egg hatches a 3; best stays 4, so the egg does not change.
    const same = visitBuy(start, eggFire, () => 0, rules).visit;
    expect(changedCards(states(start.save), states(same.save)).redrawn).toEqual([]);
    // A level 7 creature raises best, so the egg now hatches a 5.
    const up = buys(start, [{ type: 'creature', kind: 'fire', level: 7, price: 98 }]);
    expect(keys(changedCards(states(start.save), states(up.save)).redrawn)).toEqual(['egg:fire']);
  });
});

describe('doubleTapGuard', () => {
  it('ignores a second tap on the same card for 250 ms, but never another card', () => {
    const accept = doubleTapGuard();
    expect(accept('fire:1', 1000)).toBe(true);
    expect(accept('fire:1', 1100)).toBe(false);
    expect(accept('water:1', 1100)).toBe(true);
    expect(accept('fire:1', 1249)).toBe(false);
    expect(accept('fire:1', 1250)).toBe(true);
  });
});
