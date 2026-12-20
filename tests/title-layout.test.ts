import { describe, expect, it } from 'vitest';
import { WORLD_H, type Rect } from '../src/render/feel';
import { pickLayout, titleLayout } from '../src/render/title';
import { settingsLayout } from '../src/render/settings';

const overlap = (a: Rect, b: Rect): boolean =>
  a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
const inside = (r: Rect, w: number): boolean => r.x - r.w / 2 >= 0 && r.x + r.w / 2 <= w && r.y - r.h / 2 >= 0 && r.y + r.h / 2 <= WORLD_H;

describe('titleLayout', () => {
  for (const w of [1600, 2200, 2597, 2800]) {
    for (const items of [0, 1, 2, 3, 4]) {
      it(`has big, separate, on-screen buttons at width ${w} with ${items} faces`, () => {
        const l = titleLayout(w, items);
        const all = [l.back, l.gear, l.play, ...l.faces, l.versionHit];
        for (const r of all) expect(inside(r, w)).toBe(true);
        for (const r of [l.back, l.gear, l.play, ...l.faces]) {
          expect(r.w).toBeGreaterThanOrEqual(110);
          expect(r.h).toBeGreaterThanOrEqual(110);
        }
        expect(l.play.w).toBeGreaterThanOrEqual(200);
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
        expect(l.titleMaxW).toBeGreaterThan(900);
        expect(l.titleX - l.titleMaxW / 2).toBeGreaterThanOrEqual(l.back.x + l.back.w / 2);
        expect(l.titleX + l.titleMaxW / 2).toBeLessThanOrEqual(l.gear.x - l.gear.w / 2);
        // the faces and Play stay in the bottom band, below the painted babies and egg
        for (const r of [l.play, ...l.faces]) expect(r.y - r.h / 2).toBeGreaterThanOrEqual(940);
      });
    }
  }
  it('puts Play in the middle, the faces to its left, and back top-left / gear top-right', () => {
    const l = titleLayout(1600, 3);
    expect(l.play.x).toBe(800);
    for (const f of l.faces) expect(f.x).toBeLessThan(l.play.x);
    expect(l.back.x).toBeLessThan(l.gear.x);
    expect(l.back.y).toBe(l.gear.y);
  });
});

describe('pickLayout', () => {
  for (const w of [1600, 2597]) {
    it(`fits four faces and a cancel button in one centred row at ${w}`, () => {
      const p = pickLayout(w, 4);
      const all = [...p.faces, p.cancel];
      expect(p.faces).toHaveLength(4);
      for (const r of all) {
        expect(inside(r, w)).toBe(true);
        expect(r.w).toBeGreaterThanOrEqual(110);
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
      expect((all[0]!.x + all[4]!.x) / 2).toBeCloseTo(w / 2);
    });
  }
});

describe('settingsLayout', () => {
  for (const w of [1600, 2597]) {
    it(`has three big buttons and a close button on the panel at ${w}`, () => {
      const l = settingsLayout(w);
      const btns = [l.faces, l.sound, l.music, l.close];
      for (const r of btns) {
        expect(r.w).toBeGreaterThanOrEqual(110);
        expect(r.h).toBeGreaterThanOrEqual(110);
        expect(inside(r, w)).toBe(true);
      }
      for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) expect(overlap(btns[i]!, btns[j]!)).toBe(false);
      for (const r of [l.faces, l.sound, l.music]) {
        expect(r.x - r.w / 2).toBeGreaterThan(l.panel.x - l.panel.w / 2);
        expect(r.x + r.w / 2).toBeLessThan(l.panel.x + l.panel.w / 2);
      }
      expect(inside(l.panel, w)).toBe(true);
    });
  }
});
