import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { bookPages, slotChampion, slotFound, pageProgress, bookLayout, NAME_MAX } from '../src/render/book';
import { slotEntry } from '../src/render/journal';
import { WORLD_H, type Rect } from '../src/render/feel';
import { fitFontSize, textWidth, wrapText } from '../src/render/textFit';
import { unlockBook } from '../src/save/debug';
import { defaultSave } from '../src/save/types';

const data = loadGameData();
const pages = bookPages(data);

describe('bookPages', () => {
  it('has six pages in order with the right slot counts', () => {
    expect(pages.map((p) => p.id)).toEqual(['fire', 'water', 'earth', 'air', 'mix1', 'mix2']);
    expect(pages.map((p) => p.slots.length)).toEqual([10, 10, 10, 10, 12, 12]);
    expect([...new Set(pages[4]!.slots.map((s) => s.kind))]).toEqual(['steam', 'lava', 'lightning']);
    expect([...new Set(pages[5]!.slots.map((s) => s.kind))]).toEqual(['mud', 'rain_cloud', 'dust_bunny']);
    expect(pages[4]!.tab).toEqual({ kind: 'steam', level: 1 });
    expect(pages[5]!.tab).toEqual({ kind: 'mud', level: 1 });
    expect(pages[4]!.slots.slice(0, 4).map((s) => s.level)).toEqual([1, 4, 7, 10]);
    expect(pages[0]!.slots.map((s) => s.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('level 1 comes from the egg, higher levels from two of the level below', () => {
    const fire = pages[0]!.slots;
    expect(fire[0]!.recipe).toEqual({ type: 'egg' });
    expect(fire[4]!.recipe).toEqual({ type: 'pair', left: { kind: 'fire', level: 4 }, right: { kind: 'fire', level: 4 } });
  });

  it('mix stage 1 is the two parents; later stages are two of the previous stage', () => {
    const steam = pages[4]!.slots;
    expect(steam[0]!.recipe).toEqual({ type: 'pair', left: { kind: 'fire', level: 1 }, right: { kind: 'water', level: 1 } });
    expect(steam[1]!.recipe).toEqual({ type: 'pair', left: { kind: 'steam', level: 1 }, right: { kind: 'steam', level: 1 } });
    expect(steam[3]!.recipe).toEqual({ type: 'pair', left: { kind: 'steam', level: 7 }, right: { kind: 'steam', level: 7 } });
  });
});

describe('found and progress', () => {
  const found = new Set(['fire:1', 'fire:2', 'fire:3', 'water:1', 'steam:5', 'steam:10', 'lava:9']);
  it('counts found slots per page', () => {
    expect(pageProgress(pages[0]!, found)).toEqual({ found: 3, total: 10 });
    expect(pageProgress(pages[1]!, found)).toEqual({ found: 1, total: 10 });
    expect(pageProgress(pages[2]!, found)).toEqual({ found: 0, total: 10 });
    expect(pageProgress(pages[4]!, found)).toEqual({ found: 3, total: 12 });
  });
  it('an element slot needs its own level; a mix stage slot any level in its range', () => {
    expect(slotFound(pages[0]!.slots[3]!, found)).toBe(false);
    expect(slotFound(pages[0]!.slots[2]!, found)).toBe(true);
    expect(slotFound(pages[4]!.slots[0]!, found)).toBe(false); // steam s1
    expect(slotFound(pages[4]!.slots[1]!, found)).toBe(true); // steam s2 (level 5)
    expect(slotFound(pages[4]!.slots[2]!, found)).toBe(false);
    expect(slotFound(pages[4]!.slots[3]!, found)).toBe(true); // steam s4 (level 10)
    expect(slotFound(pages[4]!.slots[6]!, found)).toBe(true); // lava s3 (level 9)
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
  it('only stage 4 of a graduated mix shows the badge', () => {
    expect(slotChampion(pages[4]!.slots[3]!, champions)).toBe(true); // steam s4
    expect(slotChampion(pages[4]!.slots[2]!, champions)).toBe(false); // steam s3
    expect(slotChampion(pages[4]!.slots[7]!, champions)).toBe(false); // lava s4
  });
});

describe('bookLayout', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 2200, 2597, 2800]) {
    for (const page of pages) {
      it(`fits page ${page.id} at width ${w}`, () => {
        const l = bookLayout(w, pages.length, page.slots.length, page.cols, page.rows, page.mixRows);
        const all: Rect[] = [l.back, ...l.tabs, l.progress];
        for (const s of l.slots) all.push(s.art, s.name);
        for (const s of l.slots) if (s.arrow && s.recipe) all.push(s.arrow, s.recipe);
        all.push(...l.rowRecipes, ...l.rowArrows);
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

describe('the secret page', () => {
  const found = new Set(['thumpadon:10']);
  const withSecret = bookPages(data, found);
  const secret = withSecret[withSecret.length - 1]!;

  it('does not exist until the first Thumpadon is found', () => {
    expect(bookPages(data, new Set())).toEqual(pages);
    expect(bookPages(data, new Set(['thumpadon_tidal:10', 'fire:10', 'lava:10']))).toEqual(pages);
  });

  it('is added last with six slots, and leaves the other pages alone', () => {
    expect(withSecret.slice(0, -1)).toEqual(pages);
    expect(secret.id).toBe('secret');
    expect(secret.tab).toEqual({ kind: 'thumpadon', level: 10 });
    expect([secret.cols, secret.rows, secret.mixRows]).toEqual([3, 2, false]);
    expect(secret.slots.map((s) => s.kind)).toEqual(['thumpadon', 'thumpadon_tidal', 'thumpadon_storm', 'thumpadon_grove', 'thumpadon_mist', 'thumpadon_prism']);
    expect(secret.slots.every((s) => s.secret === true && s.level === 10 && !s.top)).toBe(true);
  });

  it('shows the two champion parents, and two different forms for the finale', () => {
    expect(secret.slots[0]!.recipe).toEqual({ type: 'pair', left: { kind: 'fire', level: 10, champion: true }, right: { kind: 'lava', level: 10, champion: true } });
    const finale = secret.slots[5]!.recipe;
    expect(finale).toEqual({ type: 'pair', left: { kind: 'thumpadon', level: 10 }, right: { kind: 'thumpadon_tidal', level: 10 } });
  });

  it('counts only the forms that were made', () => {
    expect(secret.slots.map((s) => slotFound(s, found))).toEqual([true, false, false, false, false, false]);
    expect(pageProgress(secret, found)).toEqual({ found: 1, total: 6 });
  });

  it('unlockBook never adds a secret', () => {
    const save = unlockBook(defaultSave(), data);
    expect(save.found.some((k) => k.startsWith('thumpadon'))).toBe(false);
  });

  for (const w of [1600, 1727, 2200, 2800]) {
    it(`fits seven tabs and the secret page at width ${w}`, () => {
      for (const page of withSecret) {
        const l = bookLayout(w, withSecret.length, page.slots.length, page.cols, page.rows, page.mixRows, page.slots.some((x) => x.secret));
        const all: Rect[] = [l.back, ...l.tabs, l.progress, ...l.slots.flatMap((s) => [s.art, s.name, ...(s.stars ? [s.stars] : [])])];
        for (const s of l.slots) if (s.arrow && s.recipe) all.push(s.arrow, s.recipe);
        all.push(...l.rowRecipes, ...l.rowArrows);
        for (const t of l.tabs) expect(t.w).toBeGreaterThanOrEqual(110);
        for (const r of all) {
          expect(r.x - r.w / 2).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
          expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
        }
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++) {
            const [a, b] = [all[i]!, all[j]!];
            expect(Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h).toBe(false);
          }
      }
    });
  }
});

describe('names under the pictures', () => {
  const all = bookPages(data, new Set(['thumpadon:10']));
  const kindOf = (id: string): string => (id.startsWith('mix') ? 'mix' : id === 'secret' ? 'secret' : 'element');
  for (const w of [1600, 1727, 2800]) {
    for (const kind of ['element', 'mix', 'secret']) {
      it(`every ${kind} name fits at one big size at width ${w}`, () => {
        const group = all.filter((p) => kindOf(p.id) === kind);
        const names = group.flatMap((p) => p.slots.map((s) => slotEntry(data, s).name));
        const page = group[0]!;
        const l = bookLayout(w, all.length, page.slots.length, page.cols, page.rows, page.mixRows, kind === 'secret');
        const box = l.slots[0]!.name;
        const size = fitFontSize(names, box, { max: NAME_MAX, maxLines: 2 });
        expect(size).toBeGreaterThanOrEqual(36);
        for (const n of names) for (const line of wrapText(n, size, box.w)) expect(textWidth(line, size)).toBeLessThanOrEqual(box.w);
      });
    }
  }
});
