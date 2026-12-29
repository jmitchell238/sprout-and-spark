import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { worldView } from '../src/data/worlds';
import { WORLD_H, type Rect } from '../src/render/feel';
import { SHOP_SLOTS, SHOP_TABS, shopLayout } from '../src/render/shop';

const overlap = (a: Rect, b: Rect): boolean =>
  a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;

describe('shopLayout', () => {
  for (const w of [1600, 2200, 2597, 2800]) {
    it(`fits every tab and level on one screen, big and apart, at width ${w}`, () => {
      const l = shopLayout(w);
      const tabs = Array.from({ length: SHOP_TABS }, (_, i) => l.tabRect(i));
      const slots = Array.from({ length: SHOP_SLOTS }, (_, i) => l.slotRect(i));
      const all = [...tabs, ...slots];
      for (const r of all) {
        expect(r.w).toBeGreaterThanOrEqual(150);
        expect(r.h).toBeGreaterThanOrEqual(150);
        expect(r.x - r.w / 2).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
        expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
      for (const r of all) for (const o of [l.back, l.plaque, l.jar]) expect(overlap(r, o)).toBe(false);
      // The characters are on the left of everything they sell.
      for (const t of tabs) for (const s of slots) expect(t.x).toBeLessThan(s.x);
      expect(overlap(l.back, l.plaque)).toBe(false);
      expect(overlap(l.plaque, l.jar)).toBe(false);
      expect(l.pic).toBeGreaterThanOrEqual(150);
    });
  }

  it('the egg is first, then levels read left to right, top to bottom', () => {
    const l = shopLayout(1600);
    expect(l.slotRect(1).x).toBeGreaterThan(l.slotRect(0).x);
    expect(l.slotRect(1).y).toBe(l.slotRect(0).y);
    expect(l.slotRect(4).y).toBeGreaterThan(l.slotRect(0).y);
    expect(l.slotRect(4).x).toBe(l.slotRect(0).x);
  });

  it('every world has few enough characters for the tabs', () => {
    const data = loadGameData();
    data.worlds.forEach((_, i) => {
      const view = worldView(data, i + 1);
      expect(view.elements.elements.length + view.mixes.mixes.length).toBeLessThanOrEqual(SHOP_TABS);
    });
  });
});
