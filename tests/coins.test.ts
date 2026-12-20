import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { createBoard, sell, sellPrice, tapMerge, type Board, type Piece } from '../src/sim/board';
import { enemyTeamFor } from '../src/sim/fight';
import { fightCoins, rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const rules = rulesFromData(data);

describe('coins data', () => {
  it('loads with the starter numbers', () => {
    expect(data.coins.fightWin).toEqual({ base: 5, perFightLevel: 2 });
    expect(data.coins.bossMultiplier).toBe(3);
    expect(data.coins.fightLoss).toBe(2);
    expect(data.coins.sell).toEqual({ perLevelSquared: 1, mixMultiplier: 1.5, champion: 500 });
  });
});

describe('sellPrice', () => {
  it('an element creature sells for its level squared', () => {
    expect(sellPrice({ kind: 'fire', level: 1 }, rules)).toBe(1);
    expect(sellPrice({ kind: 'water', level: 5 }, rules)).toBe(25);
    expect(sellPrice({ kind: 'earth', level: 10 }, rules)).toBe(100);
  });
  it('a mix (hybrid) sells for 1.5 times as much, rounded', () => {
    expect(sellPrice({ kind: 'steam', level: 10 }, rules)).toBe(150);
    expect(sellPrice({ kind: 'lava', level: 3 }, rules)).toBe(14); // 13.5 rounds up
    expect(sellPrice({ kind: 'mud', level: 1 }, rules)).toBe(2); // 1.5 rounds up
  });
  it('a champion sells for the flat champion price', () => {
    expect(sellPrice({ kind: 'fire', level: 10, champion: true }, rules)).toBe(500);
    expect(sellPrice({ kind: 'steam', level: 10, champion: true }, rules)).toBe(500);
  });
});

describe('sell', () => {
  const boardWith = (cell: Piece | null): Board => {
    const b = createBoard(4, 3);
    b.cells[5] = cell;
    b.cells[0] = { kind: 'air', level: 2 };
    return b;
  };
  it('empties the cell, keeps the rest, and emits one sell event', () => {
    const b = boardWith({ kind: 'fire', level: 4 });
    const r = sell(b, 5, rules);
    expect(r.board.cells[5]).toBeNull();
    expect(r.board.cells[0]).toEqual({ kind: 'air', level: 2 });
    expect(r.events).toEqual([{ type: 'sell', from: 5, kind: 'fire', level: 4, coins: 16 }]);
    expect(b.cells[5]).not.toBeNull(); // the old board is not changed
  });
  it('a champion goes for 500', () => {
    const r = sell(boardWith({ kind: 'water', level: 10, champion: true }), 5, rules);
    expect(r.events).toEqual([{ type: 'sell', from: 5, kind: 'water', level: 10, coins: 500 }]);
    expect(r.board.cells[5]).toBeNull();
  });
  it('an empty or out of range cell does nothing', () => {
    const b = boardWith(null);
    expect(sell(b, 5, rules)).toEqual({ board: b, events: [] });
    expect(sell(b, 99, rules).events).toEqual([]);
    expect(sell(b, -1, rules).events).toEqual([]);
  });
  it('existing merging is unchanged', () => {
    const b = createBoard(4, 3);
    b.cells[0] = { kind: 'fire', level: 1 };
    b.cells[1] = { kind: 'fire', level: 1 };
    const r = tapMerge(b, 0, rules);
    expect(r.events.map((e) => e.type)).toEqual(['merge']);
  });
});

describe('fightCoins', () => {
  it('a win pays base + perFightLevel x level', () => {
    expect(fightCoins('win', 1, false, rules)).toBe(7);
    expect(fightCoins('win', 12, false, rules)).toBe(29);
  });
  it('a boss win pays three times as much', () => {
    expect(fightCoins('win', 10, true, rules)).toBe(75);
  });
  it('a too-weak fight pays the small loss amount, boss or not', () => {
    expect(fightCoins('tooWeak', 5, false, rules)).toBe(2);
    expect(fightCoins('tooWeak', 10, true, rules)).toBe(2);
  });
  it('fight 10 is a boss fight in the data', () => {
    expect(enemyTeamFor(10, rules).boss).toBe(true);
    expect(enemyTeamFor(9, rules).boss).toBe(false);
  });
});
