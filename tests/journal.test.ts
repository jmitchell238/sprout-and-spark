import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { bookPages } from '../src/render/book';
import { WORLD_H, type Rect } from '../src/render/feel';
import { DESC_SIZE, JOURNAL_NAME_MAX, journalArrows, journalLayout, journalOrder, journalStep, slotEntry, strongAgainst } from '../src/render/journal';
import { balanceText, fitFontSize, lineHeight, textWidth, wrapText } from '../src/render/textFit';

const data = loadGameData();
const pages = bookPages(data, new Set(['thumpadon:10']));
const names = Object.values(data.journal.entries).map((e) => e.name);

const inside = (r: Rect, o: Rect): boolean => r.x - r.w / 2 >= o.x - o.w / 2 && r.x + r.w / 2 <= o.x + o.w / 2 && r.y - r.h / 2 >= o.y - o.h / 2 && r.y + r.h / 2 <= o.y + o.h / 2;
const overlap = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

describe('journal order', () => {
  const order = journalOrder(pages);

  it('runs through every slot of every page in book order', () => {
    expect(order).toHaveLength(70);
    expect(order[0]).toEqual({ page: 0, slot: 0 });
    expect(order[10]).toEqual({ page: 1, slot: 0 });
    expect(order[69]).toEqual({ page: 6, slot: 5 });
    expect(order.map((p) => slotEntry(data, pages[p.page]!.slots[p.slot]!).name)).toHaveLength(70);
    expect(new Set(order.map((p) => slotEntry(data, pages[p.page]!.slots[p.slot]!).name)).size).toBe(new Set(names).size);
  });

  const found = new Set(['fire:2', 'water:1', 'thumpadon:10']);
  const at = (page: number, slot: number) => ({ page, slot });

  it('goes to the next and previous found character, wrapping at the ends', () => {
    expect(journalStep(pages, found, at(0, 1), 1)).toEqual(at(1, 0));
    expect(journalStep(pages, found, at(1, 0), 1)).toEqual(at(6, 0));
    expect(journalStep(pages, found, at(6, 0), 1)).toEqual(at(0, 1));
    expect(journalStep(pages, found, at(0, 1), -1)).toEqual(at(6, 0));
  });

  it('from an unfound character still goes to found ones', () => {
    expect(journalStep(pages, found, at(0, 5), 1)).toEqual(at(1, 0));
    expect(journalStep(pages, found, at(0, 5), -1)).toEqual(at(0, 1));
  });

  it('has arrows only with two or more found', () => {
    expect(journalArrows(pages, found)).toBe(true);
    expect(journalArrows(pages, new Set(['fire:1']))).toBe(false);
    expect(journalArrows(pages, new Set())).toBe(false);
    expect(journalStep(pages, new Set(), at(0, 0), 1)).toBeNull();
  });
});

describe('strongAgainst', () => {
  it('follows the element data', () => {
    for (const e of data.elements.elements) expect(strongAgainst(data, e.id)).toEqual([{ kind: e.beats, level: 1 }]);
    const flipped = structuredClone(data);
    flipped.elements.elements[0]!.beats = 'air';
    expect(strongAgainst(flipped, 'fire')).toEqual([{ kind: 'air', level: 1 }]);
  });
  it('is empty for mixes and giants, which have no advantage in a fight', () => {
    expect(strongAgainst(data, 'steam')).toEqual([]);
    expect(strongAgainst(data, 'thumpadon')).toEqual([]);
  });
});

describe('text fitting', () => {
  it('wraps words and never cuts one', () => {
    const lines = wrapText('Lightning Dragon', 80, 500);
    expect(lines).toEqual(['Lightning', 'Dragon']);
    expect(textWidth('Dragon', 80)).toBeLessThan(500);
  });
  it('evens out the lines without adding one, so no word is left alone at the end', () => {
    const story = 'mmmm mmmm mmmm mmmm';
    expect(wrapText(story, 56, 640)).toEqual(['mmmm mmmm mmmm', 'mmmm']);
    expect(balanceText(story, 56, 640)).toEqual(['mmmm mmmm', 'mmmm mmmm']);
  });
  it('picks the largest size where every text fits', () => {
    const size = fitFontSize(['Spark', 'Lightning Dragon'], { w: 280, h: 104 }, { max: 60, maxLines: 2 });
    const fits = (s: number): boolean =>
      ['Spark', 'Lightning Dragon'].every((t) => {
        const l = wrapText(t, s, 280);
        return l.length <= 2 && l.length * lineHeight(s) <= 104 && l.every((x) => textWidth(x, s) <= 280);
      });
    expect(fits(size)).toBe(true);
    expect(fits(size + 1)).toBe(false);
  });
});

describe('journal layout', () => {
  const long = 'Wonderful mountain friends always remember to share their warm blankets with everyone who wanders home at night.'.padEnd(120, 's');
  for (const w of [1600, 1727, 2200, 2800]) {
    for (const found of [true, false]) {
      for (const giant of [true, false]) {
        for (const strong of [true, false]) {
          it(`fits at width ${w}, found ${found}, giant ${giant}, strong ${strong}`, () => {
            const l = journalLayout(w, { found, giant, strong });
            const screen: Rect = { x: w / 2, y: WORLD_H / 2, w, h: WORLD_H };
            for (const b of [l.close, l.prev, l.next]) {
              expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(88);
              expect(inside(b, screen)).toBe(true);
              expect(overlap(b, l.book)).toBe(false);
            }
            expect(overlap(l.close, l.next)).toBe(false);
            expect(inside(l.book, screen)).toBe(true);
            const left = [l.crown, l.picture, ...(l.stars ? [l.stars] : [])];
            for (const r of left) expect(inside(r, l.leftPage)).toBe(true);
            expect(inside(l.levelBadge, l.leftPage)).toBe(true);
            if (l.stars) expect(overlap(l.stars, l.levelBadge) || overlap(l.stars, l.picture)).toBe(false);
            const right = [l.name, ...(l.text ? [l.text] : []), ...(l.strong ? [l.strong] : []), l.recipe];
            for (const r of right) expect(inside(r, l.rightPage)).toBe(true);
            for (let i = 0; i < right.length; i++) for (let j = i + 1; j < right.length; j++) expect(overlap(right[i]!, right[j]!)).toBe(false);
            expect(l.text !== undefined).toBe(found);
            expect(l.strong !== undefined).toBe(found && strong);
            expect(l.stars !== undefined).toBe(found && giant);
          });
        }
      }
    }
    it(`fits every name and text at one size at width ${w}`, () => {
      const l = journalLayout(w, { found: true, giant: false, strong: true });
      const size = fitFontSize(names, l.name, { max: JOURNAL_NAME_MAX, maxLines: 2 });
      expect(size).toBeGreaterThanOrEqual(72);
      expect(DESC_SIZE).toBeGreaterThanOrEqual(48);
      for (const t of [...Object.values(data.journal.entries).map((e) => e.text), long]) {
        const lines = wrapText(t, DESC_SIZE, l.text!.w);
        expect(lines.length * lineHeight(DESC_SIZE)).toBeLessThanOrEqual(l.text!.h);
        expect(lines.join(' ')).toBe(t);
        for (const line of lines) expect(textWidth(line, DESC_SIZE)).toBeLessThanOrEqual(l.text!.w);
      }
    });
  }
});
