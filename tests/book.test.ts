import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { bookPages, slotChampion, slotFound, slotDisplayLevel, pageProgress, bookLayout } from '../src/render/book';
import { WORLD_H, type Rect } from '../src/render/feel';

const data = loadGameData();
const pages = bookPages(data);

describe('bookPages', () => {
  it('has five pages in order with the right slot counts', () => {
    expect(pages.map((p) => p.id)).toEqual(['fire', 'water', 'earth', 'air', 'hybrids']);
    expect(pages.slice(0, 4).map((p) => p.slots.length)).toEqual([10, 10, 10, 10]);
    expect(pages[4]!.slots.map((s) => s.kind)).toEqual(['steam', 'lava', 'lightning', 'mud', 'rain_cloud', 'dust_bunny']);
    expect(pages[0]!.slots.map((s) => s.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('level 1 comes from the egg, higher levels from two of the level below', () => {
    const fire = pages[0]!.slots;
    expect(fire[0]!.recipe).toEqual({ type: 'egg' });
    expect(fire[4]!.recipe).toEqual({ type: 'pair', left: { kind: 'fire', level: 4 }, right: { kind: 'fire', level: 4 } });
  });

  it('a hybrid is its two parents at level 1, shown at level 2', () => {
    const steam = pages[4]!.slots[0]!;
    expect(steam.level).toBe(2);
    expect(steam.recipe).toEqual({ type: 'pair', left: { kind: 'fire', level: 1 }, right: { kind: 'water', level: 1 } });
  });
});

describe('found and progress', () => {
  const found = new Set(['fire:1', 'fire:2', 'fire:3', 'water:1', 'steam:5']);
  it('counts found slots per page', () => {
    expect(pageProgress(pages[0]!, found)).toEqual({ found: 3, total: 10 });
    expect(pageProgress(pages[1]!, found)).toEqual({ found: 1, total: 10 });
    expect(pageProgress(pages[2]!, found)).toEqual({ found: 0, total: 10 });
    expect(pageProgress(pages[4]!, found)).toEqual({ found: 1, total: 6 });
  });
  it('an element slot needs its own level; a hybrid slot any level', () => {
    expect(slotFound(pages[0]!.slots[3]!, found)).toBe(false);
    expect(slotFound(pages[0]!.slots[2]!, found)).toBe(true);
    expect(slotFound(pages[4]!.slots[0]!, found)).toBe(true);
    expect(slotFound(pages[4]!.slots[1]!, found)).toBe(false);
  });
});

describe('slotChampion', () => {
  const champions = new Set(['fire', 'steam']);
  it('only a top level element slot shows the badge, and only for a champion kind', () => {
    expect(slotChampion(pages[0]!.slots[9]!, champions)).toBe(true); // fire 10
    expect(slotChampion(pages[0]!.slots[8]!, champions)).toBe(false); // fire 9
    expect(slotChampion(pages[1]!.slots[9]!, champions)).toBe(false); // water 10, not a champion
    expect(slotChampion(pages[0]!.slots[9]!, ['fire'])).toBe(true);
  });
  it('a hybrid slot shows the badge once that hybrid graduated', () => {
    expect(slotChampion(pages[4]!.slots[0]!, champions)).toBe(true); // steam
    expect(slotChampion(pages[4]!.slots[1]!, champions)).toBe(false); // lava
  });
});

describe('bookLayout', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 2200, 2597, 2800]) {
    for (const page of pages) {
      it(`fits page ${page.id} at width ${w}`, () => {
        const l = bookLayout(w, pages.length, page.slots.length, page.cols, page.rows);
        const all: Rect[] = [l.back, ...l.tabs, l.progress];
        for (const s of l.slots) all.push(s.art, s.arrow, s.recipe);
        for (const r of [l.back, ...l.tabs, ...l.slots.map((s) => s.art)]) {
          expect(r.w).toBeGreaterThanOrEqual(110);
          expect(r.h).toBeGreaterThanOrEqual(110);
        }
        for (const r of all) {
          expect(r.x - r.w / 2).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
          expect(r.y - r.h / 2).toBeGreaterThanOrEqual(0);
          expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
        }
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
      });
    }
  }
});

describe('slotDisplayLevel', () => {
  const hybridSlot = pages[4]!.slots[0]!;
  it('shows the highest found level of a hybrid, or the slot level when none', () => {
    expect(slotDisplayLevel(hybridSlot, new Set())).toBe(hybridSlot.level);
    const found = new Set([`${hybridSlot.kind}:2`, `${hybridSlot.kind}:10`, `${hybridSlot.kind}:7`, 'fire:9']);
    expect(slotDisplayLevel(hybridSlot, found)).toBe(10);
  });
  it('keeps an element slot at its own level', () => {
    const s = pages[0]!.slots[3]!;
    expect(slotDisplayLevel(s, new Set(['fire:9']))).toBe(s.level);
  });
});
