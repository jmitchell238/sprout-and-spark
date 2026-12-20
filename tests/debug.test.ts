import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { addCoins, addLuckyEggs, bookKeys, fillBoard, resetSave, setFightLevel, unlockBook } from '../src/save/debug';
import { HOLD_MS, TAPS_NEEDED, TAP_WINDOW_MS, emptyRun, holdProgress, nextTap } from '../src/save/debugTaps';
import { bookPages } from '../src/render/book';
import { defaultSave, migrateSave } from '../src/save/types';
import { gridForFightLevel } from '../src/sim/board';

const data = loadGameData();

describe('debug taps', () => {
  it('opens on the fifth quick tap and starts over', () => {
    let run = emptyRun();
    for (let i = 0; i < TAPS_NEEDED - 1; i++) {
      const r = nextTap(run, 1000 + i * 300);
      expect(r.open).toBe(false);
      run = r.run;
    }
    const last = nextTap(run, 1000 + (TAPS_NEEDED - 1) * 300);
    expect(last.open).toBe(true);
    expect(last.run.times).toEqual([]);
  });
  it('opens when five taps fit exactly inside the window', () => {
    let run = emptyRun();
    let opened = false;
    for (let i = 0; i < TAPS_NEEDED; i++) {
      const r = nextTap(run, i * (TAP_WINDOW_MS / (TAPS_NEEDED - 1)));
      run = r.run;
      opened = r.open;
    }
    expect(opened).toBe(true);
  });
  it('never opens when the taps are too slow, however long they go on', () => {
    let run = emptyRun();
    for (let i = 0; i < 30; i++) {
      const r = nextTap(run, i * (TAP_WINDOW_MS / 3));
      run = r.run;
      expect(r.open).toBe(false);
    }
  });
  it('holdProgress runs 0 to 1 over the hold time and is 0 with no hold', () => {
    expect(holdProgress(null, 5000)).toBe(0);
    expect(holdProgress(1000, 1000)).toBe(0);
    expect(holdProgress(1000, 1000 + HOLD_MS / 2)).toBeCloseTo(0.5);
    expect(holdProgress(1000, 1000 + HOLD_MS)).toBe(1);
    expect(holdProgress(1000, 99999)).toBe(1);
    expect(HOLD_MS).toBeGreaterThanOrEqual(1400);
    expect(HOLD_MS).toBeLessThanOrEqual(1600);
  });
});

describe('book keys', () => {
  const keys = bookKeys(data);
  it('has every element at every level', () => {
    for (const e of data.elements.elements) for (let lv = 1; lv <= data.elements.maxLevel; lv++) expect(keys).toContain(`${e.id}:${lv}`);
  });
  it('has every hybrid at each level the book shows', () => {
    const slots = bookPages(data).flatMap((p) => p.slots).filter((s) => s.hybrid);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) expect(keys).toContain(`${s.kind}:${s.level}`);
    for (const m of data.mixes.mixes) for (const lv of [1, 4, 7, 10]) expect(keys).toContain(`${m.result}:${lv}`);
  });
  it('has no duplicates and every key is a valid found key', () => {
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^[a-z0-9_]+:\d+$/);
  });
});

describe('save mutations', () => {
  it('add coins and lucky eggs without touching anything else', () => {
    const s = { ...defaultSave(), coins: 5, stars: 3 };
    const a = addCoins(s, 1000);
    expect(a.coins).toBe(1005);
    expect(a.stars).toBe(3);
    expect(addLuckyEggs(a, 5).luckyEggs).toBe(5);
    expect(s.coins).toBe(5);
  });
  it('keep results valid (clamped by migrateSave)', () => {
    const s = addCoins(defaultSave(), 5_000_000_000);
    expect(s.coins).toBe(0 + migrateSave(s)!.coins);
    expect(migrateSave(s)).toEqual(s);
  });
  it('set the fight level, never below 1', () => {
    expect(setFightLevel(defaultSave(), 7).fightLevel).toBe(7);
    expect(setFightLevel(defaultSave(), 0).fightLevel).toBe(1);
    expect(setFightLevel(defaultSave(), -4).fightLevel).toBe(1);
    expect(setFightLevel(defaultSave(), 12.8).fightLevel).toBe(12);
  });
  it('unlock the book: found keys, best levels, and nothing lost', () => {
    const s = { ...defaultSave(), found: ['fire:1', 'zzz:9'], coins: 12, best: { fire: 2 } };
    const u = unlockBook(s, data);
    expect(u.found).toContain('fire:10');
    expect(u.found).toContain('zzz:9');
    expect(u.found.filter((k) => k === 'fire:1')).toHaveLength(1);
    for (const e of data.elements.elements) expect(u.best[e.id]).toBe(data.elements.maxLevel);
    expect(u.coins).toBe(12);
    expect(migrateSave(u)).toEqual(u);
  });
  it('fill the board with one creature at the grid size of the fight level', () => {
    const s = { ...defaultSave(), fightLevel: 1 };
    const f = fillBoard(s, data, 'water', 4);
    const grid = gridForFightLevel(data.board.start, data.board.growth, 1);
    expect(f.board!.cols).toBe(grid.cols);
    expect(f.board!.rows).toBe(grid.rows);
    expect(f.board!.cells).toHaveLength(grid.cols * grid.rows);
    expect(f.board!.cells.every((c) => c !== null && c.kind === 'water' && c.level === 4)).toBe(true);
    expect(f.found).toContain('water:4');
    expect(f.best.water).toBe(4);
    expect(migrateSave(f)).toEqual(f);
  });
  it('fill clamps the level and keeps a bigger best', () => {
    const s = { ...defaultSave(), best: { fire: 8 } };
    const f = fillBoard(s, data, 'fire', 999);
    expect(f.board!.cells[0]).toEqual({ kind: 'fire', level: data.elements.maxLevel });
    expect(fillBoard(s, data, 'fire', 3).best.fire).toBe(8);
  });
  it('reset gives a brand new save', () => {
    expect(resetSave()).toEqual(defaultSave());
  });
});
