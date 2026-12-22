import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { localDateString, today } from '../src/platform/today';
import { boardLayout, giftHop, FRAME_PAD, GIFT_MIN_H, WORLD_H, type Rect } from '../src/render/feel';
import { buildBackup, parseBackup } from '../src/save/backup';
import { giftAgain, resetSave } from '../src/save/debug';
import { claimGift, giftReady } from '../src/save/gift';
import { createSaveStore, type BlobStore } from '../src/save/saveStore';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard, emptyCount } from '../src/sim/board';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';

const rules = rulesFromData(loadGameData());
const claim = (save: SaveData, date: string, board = createBoard(4, 3)) => claimGift(save, board, date, mulberry32(7), rules);

describe('localDateString', () => {
  it('uses the local calendar day on both sides of midnight', () => {
    expect(localDateString(new Date(2026, 11, 31, 23, 59, 59, 999))).toBe('2026-12-31');
    expect(localDateString(new Date(2027, 0, 1, 0, 0, 0, 0))).toBe('2027-01-01');
    expect(localDateString(new Date(2027, 2, 5, 12, 0))).toBe('2027-03-05');
  });

  it('today() is the local date of now', () => {
    const before = localDateString(new Date());
    const now = today();
    expect([before, localDateString(new Date())]).toContain(now);
  });
});

describe('giftReady', () => {
  it('is ready on any day but the claimed one, so a changed clock never locks a child out', () => {
    expect(giftReady('', '2026-12-22')).toBe(true);
    expect(giftReady('2026-12-22', '2026-12-22')).toBe(false);
    expect(giftReady('2026-12-22', '2026-12-23')).toBe(true);
    expect(giftReady('2030-01-01', '2026-12-22')).toBe(true); // clock set back
    expect(giftReady('2020-01-01', '2026-12-22')).toBe(true); // weeks missed
  });
});

describe('lastGift in the save', () => {
  it('defaults to empty, also for old saves', () => {
    expect(defaultSave().lastGift).toBe('');
    expect(migrateSave({ stars: 3 })!.lastGift).toBe('');
    expect(resetSave().lastGift).toBe('');
  });

  it('keeps only real YYYY-MM-DD dates', () => {
    for (const good of ['2026-12-22', '2028-02-29', '2027-01-01']) expect(migrateSave({ lastGift: good })!.lastGift).toBe(good);
    const bad = ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2027-2-3', ' 2026-12-22', '2026-12-22T00:00', '22-12-2026', 'today', 20261222, null, {}, []];
    for (const value of bad) expect(migrateSave({ lastGift: value })!.lastGift).toBe('');
  });

  it('survives export and import', () => {
    const player = { id: 'p1', face: 'fire', color: '#ff0000' } as const;
    const back = parseBackup(buildBackup(player, { ...defaultSave(), lastGift: '2026-12-22' }, '2026-12-22'));
    expect(JSON.stringify(back)).toContain('"lastGift":"2026-12-22"');
  });
});

describe('claimGift', () => {
  it('hatches exactly one lucky egg and marks the day in the same save', () => {
    const result = claim(defaultSave(), '2026-12-22')!;
    expect(result.kept).toBe(false);
    expect(result.save.lastGift).toBe('2026-12-22');
    expect(result.save.luckyEggs).toBe(0);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ type: 'hatch', lucky: true });
    expect(emptyCount(result.board)).toBe(11);
  });

  it('keeps the egg for the next egg press on a full board', () => {
    const board = createBoard(4, 3);
    const full = { ...board, cells: board.cells.map(() => ({ kind: 'fire', level: 1 })) };
    const result = claim({ ...defaultSave(), luckyEggs: 2 }, '2026-12-22', full)!;
    expect(result.kept).toBe(true);
    expect(result.events).toHaveLength(0);
    expect(result.board).toBe(full);
    expect(result.save.luckyEggs).toBe(3);
    expect(result.save.lastGift).toBe('2026-12-22');
  });

  it('gives one a day, and missed days do not pile up', () => {
    const first = claim(defaultSave(), '2026-12-22')!;
    expect(claim(first.save, '2026-12-22')).toBeNull();
    const later = claim(first.save, '2027-01-15')!;
    expect(later.events).toHaveLength(1);
    expect(claim(later.save, '2027-01-15')).toBeNull();
  });

  it('still gives a gift after the clock is set back', () => {
    const ahead = claim(defaultSave(), '2027-06-01')!;
    expect(claim(ahead.save, '2026-12-22')!.save.lastGift).toBe('2026-12-22');
  });

  it('is separate for each player', async () => {
    const data = new Map<string, unknown>();
    const mem: BlobStore = { get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v) };
    const store = createSaveStore(mem, mem, () => undefined);
    await store.loadProfiles();
    const a = (await store.addPlayer('fire'))!;
    const b = (await store.addPlayer('water'))!;
    const saveA = (await store.select(a.id))!;
    store.save(claim(saveA, '2026-12-22')!.save);
    const saveB = (await store.select(b.id))!;
    expect(giftReady(saveB.lastGift, '2026-12-22')).toBe(true);
    expect(giftReady((await store.select(a.id))!.lastGift, '2026-12-22')).toBe(false);
  });
});

describe('debug: gift again', () => {
  it('clears only lastGift', () => {
    const save = { ...defaultSave(), coins: 5, luckyEggs: 1, lastGift: '2026-12-22' };
    expect(giftAgain(save)).toEqual({ ...save, lastGift: '' });
  });
});

describe('gift on the board screen', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;

  it('is big, on screen, right of the board and clear of everything at every width and grid', () => {
    const problems: string[] = [];
    for (let w = 1600; w <= 2800; w += 1) {
      for (let cols = 3; cols <= 7; cols++) {
        for (let rows = Math.max(3, cols - 1); rows <= 7; rows++) { // the game never has a board much wider than tall
          const l = boardLayout(w, cols, rows);
          const r = l.gift;
          const g = l.grid;
          const board: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols + 2 * FRAME_PAD, h: g.cell * rows + 2 * FRAME_PAD };
          const name = `${w} ${cols}x${rows}`;
          if (r.h < GIFT_MIN_H || GIFT_MIN_H < 150 || r.w < 110) problems.push(`${name} small ${r.w}x${r.h}`);
          if (r.x - r.w / 2 < g.left + g.cell * cols + FRAME_PAD || r.x + r.w / 2 > w - 8 || r.y - r.h / 2 < 0 || r.y + r.h / 2 > WORLD_H - 70) problems.push(`${name} off ${r.x},${r.y}`);
          const others = { board, egg: l.egg, nest: l.nest, sword: l.sword, pot: l.jar, stall: l.shop, gear: l.gear, shelf: l.tug.shelf, book: l.book, map: l.map };
          for (const [key, o] of Object.entries(others)) if (overlap(r, o)) problems.push(`${name} covers ${key}`);
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
  });

  it('only hops a little, once every several seconds', () => {
    let moving = 0;
    for (let ms = 0; ms < 60_000; ms += 10) {
      const y = giftHop(ms);
      expect(y).toBeLessThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(-14);
      if (y < 0) moving++;
    }
    expect(moving / 6000).toBeLessThan(0.12);
    expect(moving).toBeGreaterThan(0);
    expect(giftHop(0)).toBe(0);
  });
});
