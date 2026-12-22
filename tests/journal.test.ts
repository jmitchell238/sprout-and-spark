import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { bookPages } from '../src/render/book';
import { WORLD_H, type Rect } from '../src/render/feel';
import { DESC_SIZE, JOURNAL_NAME_MAX, STAT_SIZE, formatStat, journalArrows, journalLayout, journalOrder, journalStats, journalStatsRow, journalStep, slotEntry, strongAgainst } from '../src/render/journal';
import { pieceFightPower } from '../src/sim/fight';
import { rulesFromData } from '../src/sim/rules';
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

describe('journal stats', () => {
  const rules = rulesFromData(data);
  const cases: [string, Parameters<typeof journalStats>[1], number, number][] = [
    ['Spark', { kind: 'fire', level: 1 }, 2, 10],
    ['Steamy', { kind: 'steam', level: 1 }, 3, 15],
    ['Solar Phoenix', { kind: 'fire', level: 10 }, 1024, 5120],
    ['champion Solar Phoenix', { kind: 'fire', level: 10, champion: true }, 2048, 10240],
    ['Thumpadon', { kind: 'thumpadon', level: 10 }, 8000, 40000],
    ['Mega 8 Thumpadon', { kind: 'thumpadon', level: 10, mega: 8 }, 24000, 120000],
    ['Mega 8 Prism Thumpadon', { kind: 'thumpadon_prism', level: 10, mega: 8 }, 60000, 300000],
  ];
  it.each(cases)('%s', (_name, piece, hit, health) => {
    expect(journalStats(rules, piece)).toEqual({ hit, health });
  });

  it('is the health a fight gives, and whole for every character, champion and Mega', () => {
    const slots = journalOrder(pages).map((p) => pages[p.page]!.slots[p.slot]!);
    expect(slots).toHaveLength(70);
    for (const { kind, level } of slots) {
      for (const extra of [{}, { champion: true }, { mega: 1 }, { mega: 8 }]) {
        const piece = { kind, level, ...extra };
        const { hit, health } = journalStats(rules, piece);
        expect(health).toBe(pieceFightPower(piece, rules) * data.fights.fightSeconds);
        expect(Number.isInteger(hit) && Number.isInteger(health)).toBe(true);
      }
    }
  });

  it('writes thousands with commas', () => {
    expect([2, 999, 1024, 40000, 300000, 1234567].map(formatStat)).toEqual(['2', '999', '1,024', '40,000', '300,000', '1,234,567']);
  });

  it.each([1600, 1726, 1727, 2200, 2800])('the longest numbers fit the row at full size, width %i', (w) => {
    const l = journalLayout(w, { found: true, giant: true, strong: false });
    const row = journalStatsRow(textWidth('60,000', STAT_SIZE), textWidth('300,000', STAT_SIZE));
    expect(row.width).toBeLessThanOrEqual(l.stats!.w);
    expect(row.sword).toBeLessThan(row.hit);
    expect(row.hit).toBeLessThan(row.heart);
    expect(row.heart).toBeLessThan(row.health);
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
  for (const w of [1600, 1726, 1727, 2200, 2800]) {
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
            expect(l.stats !== undefined).toBe(found);
            if (l.stats) {
              // Inside the page's drawn border line (18 in from the edge, so also clear of the fold), touching nothing.
              expect(inside(l.stats, { ...l.leftPage, w: l.leftPage.w - 48, h: l.leftPage.h - 48 })).toBe(true);
              for (const r of [...left, l.levelBadge]) expect(overlap(l.stats, r)).toBe(false);
              // The same place whether or not he is a giant.
              expect(l.stats).toEqual(journalLayout(w, { found, giant: !giant, strong }).stats);
            }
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
