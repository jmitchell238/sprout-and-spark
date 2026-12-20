import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { createBoard, type Board } from '../src/sim/board';
import { rulesFromData } from '../src/sim/rules';
import { buy, creaturePrice, nextGoal, shopItems, shopShelves } from '../src/sim/shop';

const data = loadGameData();
const rules = rulesFromData(data);

describe('shop data', () => {
  it('loads with the starter numbers', () => {
    expect('elementEgg' in data.shop).toBe(false);
    expect(data.shop.creatureMultiplier).toBe(2);
  });
});

describe('shopItems', () => {
  it('lists the four element eggs first, then found creatures cheapest first', () => {
    const items = shopItems(['fire:3', 'water:1', 'steam:2', 'fire:1'], {}, rules);
    expect(items.slice(0, 4)).toEqual(['fire', 'water', 'earth', 'air'].map((element) => ({ type: 'egg', element, price: 2 })));
    expect(items.slice(4).map((i) => (i.type === 'creature' ? `${i.kind}:${i.level}:${i.price}` : '?'))).toEqual(['fire:1:2', 'water:1:2', 'steam:2:12', 'fire:3:18']);
  });
  it('prices: 2 x sell price, mixes x1.5 automatically', () => {
    expect(creaturePrice('fire', 5, rules)).toBe(50);
    expect(creaturePrice('earth', 10, rules)).toBe(200);
    expect(creaturePrice('steam', 10, rules)).toBe(300);
    expect(creaturePrice('mud', 1, rules)).toBe(4); // sell 1.5 rounds to 2, times 2
  });
  it('egg price follows best: best fire 6 -> egg level 4 -> 32', () => {
    const eggs = shopItems([], { fire: 6 }, rules).slice(0, 4);
    expect(eggs.find((i) => i.type === 'egg' && i.element === 'fire')?.price).toBe(32);
    expect(eggs.find((i) => i.type === 'egg' && i.element === 'water')?.price).toBe(2);
  });
  it('a missing best means a level 1 egg for 2 coins', () => {
    expect(shopItems([], {}, rules).slice(0, 4).every((i) => i.type === 'egg' && i.price === 2)).toBe(true);
  });
  it('skips duplicates, junk and unknown kinds, and never sells champions', () => {
    const items = shopItems(['fire:1', 'fire:1', 'bogus', 'fire:99', 'ghost:2', 'air:0'], {}, rules);
    expect(items.filter((i) => i.type === 'creature')).toHaveLength(1);
    expect(items.some((i) => i.type === 'creature' && 'champion' in i)).toBe(false);
  });
  it('an empty collection still has the four eggs', () => {
    expect(shopItems([], {}, rules)).toHaveLength(4);
  });
});

describe('shopShelves', () => {
  const found = ['fire:3', 'water:1', 'steam:2', 'fire:1', 'fire:2', 'mud:1', 'steam:1', 'lava:4', 'bogus', 'fire:99'];
  const shelves = shopShelves(found, { fire: 6 }, rules);
  it('has one shelf per element in the game element order', () => {
    expect(shelves.elements.map((e) => e.element)).toEqual(rules.egg.elements.map((e) => e.id));
    expect(shelves.elements.map((e) => e.element)).toEqual(['fire', 'water', 'earth', 'air']);
  });
  it('each shelf has the egg and only that element found creatures, level 1 upward', () => {
    const fire = shelves.elements[0]!;
    expect(fire.egg).toEqual({ type: 'egg', element: 'fire', price: 32 });
    expect(fire.creatures.map((c) => `${c.kind}:${c.level}:${c.price}`)).toEqual(['fire:1:2', 'fire:2:8', 'fire:3:18']);
    expect(shelves.elements[1]!.creatures.map((c) => c.level)).toEqual([1]);
    expect(shelves.elements[2]!.creatures).toEqual([]);
  });
  it('the egg shows the level it hatches without luck (best minus 2, never below 1)', () => {
    expect(shelves.elements[0]!.hatchLevel).toBe(4);
    expect(shelves.elements[1]!.hatchLevel).toBe(1);
    expect(shopShelves([], { air: 10 }, rules).elements[3]!.hatchLevel).toBe(8);
  });
  it('mixes are in mix-rule order, then by level, and never repeat or include junk', () => {
    const order = rules.mixes.map((m) => m.result);
    const got = shelves.mixes.map((m) => `${m.kind}:${m.level}`);
    expect(got).toEqual(['steam:1', 'steam:2', 'lava:4', 'mud:1'].sort((a, b) => order.indexOf(a.split(':')[0]!) - order.indexOf(b.split(':')[0]!) || Number(a.split(':')[1]) - Number(b.split(':')[1])));
    expect(shopShelves(['fire:1', 'fire:1'], {}, rules).elements[0]!.creatures).toHaveLength(1);
  });
  it('holds exactly what shopItems sells (same prices, nothing extra)', () => {
    const count = shelves.elements.reduce((n, e) => n + 1 + e.creatures.length, 0) + shelves.mixes.length;
    expect(count).toBe(shopItems(found, { fire: 6 }, rules).length);
  });
});

describe('nextGoal', () => {
  const items = shopItems(['fire:5', 'fire:1'], { fire: 6 }, rules);
  it('is the cheapest item the child cannot afford', () => {
    expect(nextGoal(items, 1)).toMatchObject({ price: 2 });
    expect(nextGoal(items, 2)).toMatchObject({ price: 32 });
  });
  it('is null when everything is affordable', () => {
    expect(nextGoal(items, 1000)).toBeNull();
  });
});

describe('buy', () => {
  const eggFire = { type: 'egg', element: 'fire', price: 32 } as const;
  const boardWith = (cells: Record<number, { kind: string; level: number }>): Board => {
    const b = createBoard(4, 3);
    for (const [i, p] of Object.entries(cells)) b.cells[Number(i)] = p;
    return b;
  };
  it('an egg takes its coins and hatches at best minus 2 in the first empty cell', () => {
    const b = boardWith({ 0: { kind: 'air', level: 1 }, 1: { kind: 'air', level: 1 } });
    const r = buy(b, 40, eggFire, () => 0.99, { fire: 6 }, rules);
    expect(r.refused).toBeNull();
    expect(r.coins).toBe(8);
    expect(r.board.cells[2]).toEqual({ kind: 'fire', level: 4 });
    expect(r.events).toEqual([{ type: 'hatch', index: 2, kind: 'fire', level: 4, lucky: false }]);
    expect(b.cells[2]).toBeNull(); // the old board is untouched
  });
  it('a lucky roll hatches one level higher with the lucky flag', () => {
    const r = buy(createBoard(4, 3), 32, eggFire, () => 0, { fire: 6 }, rules);
    expect(r.board.cells[0]).toEqual({ kind: 'fire', level: 5, lucky: true });
    expect(r.events).toEqual([{ type: 'hatch', index: 0, kind: 'fire', level: 5, lucky: true }]);
    expect(r.coins).toBe(0);
  });
  it('a new player egg hatches at level 1', () => {
    const r = buy(createBoard(4, 3), 2, { type: 'egg', element: 'water', price: 2 }, () => 0.99, {}, rules);
    expect(r.board.cells[0]).toEqual({ kind: 'water', level: 1 });
  });
  it('a creature comes out exactly as bought, in the first empty cell (row-major)', () => {
    const b = boardWith({ 0: { kind: 'air', level: 1 }, 2: { kind: 'air', level: 1 } });
    const item = { type: 'creature', kind: 'steam', level: 3, price: 18 * 2 } as const;
    const r = buy(b, 40, item, () => 0.5, {}, rules);
    expect(r.board.cells[1]).toEqual({ kind: 'steam', level: 3 });
    expect(r.coins).toBe(4);
    expect(r.events).toEqual([{ type: 'hatch', index: 1, kind: 'steam', level: 3, lucky: false }]);
  });
  it('refuses with "poor" and changes nothing when the child cannot pay', () => {
    const b = createBoard(4, 3);
    const r = buy(b, 31, eggFire, () => 0.5, {}, rules);
    expect(r).toEqual({ board: b, coins: 31, events: [], refused: 'poor' });
  });
  it('refuses with "full" and changes nothing when there is no empty cell', () => {
    const b = createBoard(4, 3);
    b.cells = b.cells.map(() => ({ kind: 'earth', level: 1 }));
    const r = buy(b, 500, eggFire, () => 0.5, {}, rules);
    expect(r).toEqual({ board: b, coins: 500, events: [], refused: 'full' });
  });
  it('exactly enough coins is enough', () => {
    expect(buy(createBoard(4, 3), 32, eggFire, () => 0.5, {}, rules).refused).toBeNull();
  });
});
