import { describe, expect, it } from 'vitest';
import { CUE_GAP, cueLength, cueVoices } from '../src/audio/sfx';
import { loadGameData } from '../src/data/load';
import { allMonsterDefs, MONSTER_ACTIONS } from '../src/render/anim/monsterDefs';
import { bookLayout, bookPages } from '../src/render/book';
import { newlyFound, planAnimation, WORLD_H, type Rect } from '../src/render/feel';
import { EYES, feedTimeline, megaBadge, megaFeatures, megaFinaleTimeline, megaFit, megaPoints, megaScale } from '../src/render/megaLook';
import { createBoard, dragMerge, type Board, type Cell } from '../src/sim/board';
import { rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const rules = rulesFromData(data);
const { max } = data.secret.mega;
const LEVELS = Array.from({ length: max + 1 }, (_, i) => i);
const giants = allMonsterDefs();

describe('badge, size and features', () => {
  it('shows 10 for a new giant and 18 at the top', () => {
    expect(LEVELS.map((m) => megaBadge(data.secret.level, m))).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
  });
  it('grows in a straight line from 1 to 1.25', () => {
    expect(megaScale(0, max)).toBe(1);
    expect(megaScale(max, max)).toBe(1.25);
    for (let m = 1; m <= max; m++) expect(megaScale(m, max) - megaScale(m - 1, max)).toBeCloseTo(0.25 / max);
    expect(megaScale(99, max)).toBe(1.25);
    expect(megaScale(-1, max)).toBe(1);
  });
  it('makes every Mega level strictly bigger for all thirteen giants, width cap or not', () => {
    expect(giants).toHaveLength(15);
    for (const def of giants) {
      const finale = def.id === data.secret.finale.id;
      for (const cell of [110, 160, 240]) {
        const fits = LEVELS.map((m) => megaFit(cell, def.anchors.bodyHeight, def.anchors.bodyWidth, finale, m, max));
        for (let m = 1; m <= max; m++) expect(fits[m]!.scale).toBeGreaterThan(fits[m - 1]!.scale);
        expect(fits[max]!.scale / fits[0]!.scale).toBeCloseTo(1.25);
        // Feet stay put.
        expect(new Set(fits.map((f) => f.feetY)).size).toBe(1);
      }
    }
  });
  it('adds the eyes at 2, crystals at 4, ground at 6 and the crown at 8', () => {
    expect(LEVELS.map((m) => megaFeatures(m).eyes)).toEqual(LEVELS.map((m) => m >= 2));
    expect(LEVELS.map((m) => megaFeatures(m).crystals)).toEqual(LEVELS.map((m) => m >= 4));
    expect(LEVELS.map((m) => megaFeatures(m).ground)).toEqual(LEVELS.map((m) => m >= 6));
    expect(LEVELS.map((m) => megaFeatures(m).crown)).toEqual(LEVELS.map((m) => m >= 8));
  });
  it('has a place for the eye, crown and sparks on every frame of every giant', () => {
    for (const def of giants) {
      for (const action of MONSTER_ACTIONS) {
        for (let frame = 0; frame < 4; frame++) {
          const at = megaPoints(def.id, action, frame)!;
          expect(at.sparks).toHaveLength(4);
          // Inside the sheet's frame, above the feet, and the crown above the eye.
          for (const p of [at.eye, at.crown, ...at.sparks]) {
            expect(Math.abs(p.x)).toBeLessThan(def.anchors.cell.w / 2);
            expect(p.y).toBeLessThan(0);
            expect(p.y).toBeGreaterThan(-def.anchors.cell.h - 20);
          }
          // The crown's band sits clear above the eye.
          expect(at.crown.y).toBeLessThanOrEqual(at.eye.y - 6);
        }
      }
      expect(megaPoints(def.id, 'idle', 0)!.eye).toEqual(EYES[def.id]);
    }
    expect(megaPoints('fire', 'idle', 0)).toBeNull();
  });
});

describe('the crystal glow layers', () => {
  const files = Object.keys(import.meta.glob('../public/assets/anim/*.png'));
  it('has one half-size layer beside every sheet', () => {
    for (const def of giants) expect(files).toContain(`../public/assets/anim/${def.id}_glow.png`);
  });
});

describe('timelines', () => {
  it('feeds in about a second with the chomp first', () => {
    const t = feedTimeline();
    expect(t.endMs).toBeGreaterThanOrEqual(1000);
    expect(t.endMs).toBeLessThanOrEqual(1300);
    expect(t.chompMs).toBeLessThanOrEqual(t.flashAt);
    expect(t.flashAt).toBeLessThanOrEqual(t.roarAt);
    expect(t.roarAt).toBeLessThan(t.badgeAt);
    expect(t.badgeAt).toBeLessThan(t.endMs);
  });
  it('shows the top Mega moment in at most 4 seconds: eight stars, then the crown, then the roar', () => {
    const t = megaFinaleTimeline();
    expect(t.endMs).toBeLessThanOrEqual(4000);
    expect(t.stars).toHaveLength(max);
    for (let i = 1; i < t.stars.length; i++) expect(t.stars[i]!).toBeGreaterThan(t.stars[i - 1]!);
    expect(t.appearAt).toBeLessThan(t.stars[0]!);
    expect(t.stars.at(-1)!).toBeLessThan(t.crownAt);
    expect(t.crownAt).toBeLessThan(t.roarAt);
    expect(t.roarAt).toBeLessThan(t.shrinkAt);
    expect(t.shrinkAt).toBeLessThan(t.endMs);
  });
});

describe('animation steps', () => {
  const board = (cells: Cell[]): Board => ({ ...createBoard(2, 1), cells });
  const giant: Cell = { kind: 'thumpadon', level: 10, mega: 7 };
  const food: Cell = { kind: 'water', level: 10, champion: true };

  it.each([
    ['the champion dragged onto the giant', [food, giant]],
    ['the giant dragged onto the champion', [giant, food]],
  ])('plans one mega step with %s', (_name, cells) => {
    const { events } = dragMerge(board(cells as Cell[]), 0, 1, rules);
    expect(planAnimation(events, 0)).toEqual([{ type: 'mega', from: 0, to: 1, kind: 'thumpadon', level: 10, mega: 8, eaten: 'water' }]);
    expect(newlyFound(events, new Set())).toEqual([]);
  });

  it("carries a Prism's inherited Mega level into its entrance", () => {
    const forms: Cell[] = [{ kind: 'thumpadon', level: 10, mega: 3 }, { kind: 'thumpadon_tidal', level: 10, mega: 5 }];
    const { events } = dragMerge(board(forms), 0, 1, rules, true);
    expect(planAnimation(events, 0)).toMatchObject([{ type: 'secret', kind: 'thumpadon_prism', mega: 5 }]);
  });
});

describe('the giant roar and the chomp', () => {
  const levels = LEVELS.slice(1);
  const lowest = (m: number): number => Math.min(...cueVoices('megaRoar', m).map((v) => v.from));

  it('gets longer and deeper with every Mega level, from about 1.6 to 2.6 seconds', () => {
    expect(cueLength('megaRoar', 1)).toBeCloseTo(1.6, 1);
    expect(cueLength('megaRoar', max)).toBeCloseTo(2.6, 1);
    for (const m of levels.slice(1)) {
      expect(cueLength('megaRoar', m)).toBeGreaterThan(cueLength('megaRoar', m - 1));
      expect(lowest(m)).toBeLessThan(lowest(m - 1));
      expect(cueVoices('megaRoar', m)[0]!.from).toBeLessThan(cueVoices('megaRoar', m - 1)[0]!.from);
    }
    expect(cueLength('megaRoar', 1)).toBeGreaterThan(cueLength('roar'));
  });

  it('is finite, loud but below clipping, and has a strong growl above 150 Hz for small speakers', () => {
    const roarPeak = cueVoices('roar').reduce((sum, v) => sum + v.peak, 0);
    for (const m of levels) {
      const voices = cueVoices('megaRoar', m);
      for (const v of voices) {
        for (const n of [v.from, v.to ?? v.from, v.at, v.dur, v.peak, v.attack ?? 0, v.hold ?? 0]) expect(Number.isFinite(n)).toBe(true);
        expect(v.from).toBeGreaterThan(0);
        expect(v.hold ?? 0).toBeGreaterThanOrEqual(v.attack ?? 0);
        expect(v.hold ?? 0).toBeLessThan(v.dur);
      }
      const total = voices.reduce((sum, v) => sum + v.peak, 0);
      expect(total).toBeGreaterThan(roarPeak);
      // The effects bus is at 0.22 and music at 0.16: even every voice at once stays under full scale.
      const rattle = voices.filter((v) => v.dur < 0.2).reduce((sum, v) => sum + v.peak, 0);
      const sustained = total - rattle;
      expect((sustained + 0.4) * 0.22).toBeLessThan(0.84);
      const growl = voices.filter((v) => v.dur > 1 && (v.to ?? v.from) >= 100 && v.from >= 150 && v.from <= 700);
      expect(growl.length).toBeGreaterThanOrEqual(3);
    }
    expect(CUE_GAP.megaRoar).toBeGreaterThan(0);
    expect(cueLength('chomp')).toBeLessThan(0.4);
  });
});

describe('the secret page with its stars', () => {
  const found = new Set([`${data.secret.unlock}:${data.secret.level}`]);
  const pages = bookPages(data, found);
  const page = pages.at(-1)!;
  const overlap = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

  it.each([1600, 2133, 2597, 2800])('keeps the star rows on the page and clear of the recipes at width %i', (w) => {
    const l = bookLayout(w, pages.length, page.slots.length, page.cols, page.rows, page.mixRows, true);
    const all = [l.back, ...l.tabs, l.progress, ...l.slots.flatMap((s) => [s.art, s.stars!, s.arrow!, s.recipe!])];
    for (const r of all) {
      expect(r.x - r.w / 2).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
      expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
  });
});
