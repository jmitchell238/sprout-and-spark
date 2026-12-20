import { describe, expect, it } from 'vitest';
import { WORLD_H, type Rect } from '../src/render/feel';
import { SHELF_SLOTS, SHELF_X_PX, SHELF_Y_PX, SHOP_BG_W, shopLayout } from '../src/render/shop';

const overlap = (a: Rect, b: Rect): boolean =>
  a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;

describe('shopLayout', () => {
  for (const w of [1600, 2200, 2597, 2800]) {
    it(`puts items on the painted shelves, big and apart, at width ${w}`, () => {
      const l = shopLayout(w, 60);
      // Where the painted shelves really land.
      const left = (w - SHOP_BG_W * l.scale) / 2;
      const paintedL = left + SHELF_X_PX.left * l.scale;
      const paintedR = left + SHELF_X_PX.right * l.scale;
      expect(l.shelfY).toEqual(SHELF_Y_PX.map((y) => y * (WORLD_H / 900)));
      const rects: Rect[] = [];
      for (let row = 0; row < 4; row++) {
        for (let slot = 0; slot < SHELF_SLOTS; slot++) {
          const r = l.elementRect(row, slot);
          rects.push(r);
          // Stands on its own shelf: the shelf top is inside the rect, nearer its bottom, and above the next shelf.
          expect(r.y - r.h / 2).toBeLessThan(l.shelfY[row]!);
          expect(r.y + r.h / 2).toBeGreaterThan(l.shelfY[row]!);
          if (row < 4) expect(r.y + r.h / 2).toBeLessThan(l.shelfY[row + 1]!);
          if (row > 0) expect(r.y - r.h / 2).toBeGreaterThan(l.shelfY[row - 1]!);
          expect(r.w).toBeGreaterThanOrEqual(110);
          expect(r.h).toBeGreaterThanOrEqual(110);
          expect(r.x - r.w / 2).toBeGreaterThanOrEqual(Math.max(paintedL, 0));
          expect(r.x + r.w / 2).toBeLessThanOrEqual(Math.min(paintedR, w));
          expect(r.y - r.h / 2).toBeGreaterThanOrEqual(l.plaque.y + l.plaque.h / 2);
          expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
        }
      }
      for (let i = 0; i < l.mixPerPage; i++) {
        const r = l.mixRect(i);
        rects.push(r);
        expect(r.y).toBeGreaterThan(l.shelfY[4]! - r.h);
        expect(r.y - r.h / 2).toBeLessThan(l.shelfY[4]!);
        expect(r.y + r.h / 2).toBeGreaterThan(l.shelfY[4]!);
        expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
        expect(r.w).toBeGreaterThanOrEqual(110);
        expect(r.h).toBeGreaterThanOrEqual(110);
        expect(r.x - r.w / 2).toBeGreaterThanOrEqual(Math.max(paintedL, 0));
        expect(r.x + r.w / 2).toBeLessThanOrEqual(Math.min(paintedR, w));
      }
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i]!, rects[j]!)).toBe(false);
      for (const r of rects) for (const o of [l.back, l.plaque, l.jar]) expect(overlap(r, o)).toBe(false);
      expect(overlap(l.back, l.plaque)).toBe(false);
      expect(overlap(l.plaque, l.jar)).toBe(false);
      expect(l.jar.x + l.jar.w / 2).toBeLessThanOrEqual(w);
    });
  }

  it('the egg is first on a shelf, then levels 1 to 10 left to right', () => {
    const l = shopLayout(1600, 0);
    for (let slot = 1; slot < SHELF_SLOTS; slot++) expect(l.elementRect(0, slot).x).toBeGreaterThan(l.elementRect(0, slot - 1).x);
    expect(l.elementRect(0, 0).y).toBeLessThan(l.elementRect(1, 0).y);
    expect(l.elementRect(3, 0).y).toBeLessThan(l.mixRect(0).y);
  });

  it('the mix shelf shows arrows only when there are more mixes than fit, and they are big and in the shelf', () => {
    for (const w of [1600, 2597, 2800]) {
      const few = shopLayout(w, SHELF_SLOTS);
      expect(few.mixPaged).toBe(false);
      expect(few.mixPages).toBe(1);
      const many = shopLayout(w, SHELF_SLOTS + 1);
      expect(many.mixPaged).toBe(true);
      expect(many.mixPages).toBeGreaterThan(1);
      expect(many.mixPerPage * many.mixPages).toBeGreaterThanOrEqual(SHELF_SLOTS + 1);
      for (const a of [many.mixPrev, many.mixNext]) {
        expect(a.w).toBeGreaterThanOrEqual(110);
        expect(a.h).toBeGreaterThanOrEqual(110);
        expect(a.x - a.w / 2).toBeGreaterThanOrEqual(many.span.left);
        expect(a.x + a.w / 2).toBeLessThanOrEqual(many.span.right);
        expect(a.y + a.h / 2).toBeLessThanOrEqual(WORLD_H);
        for (let i = 0; i < many.mixPerPage; i++) expect(overlap(a, many.mixRect(i))).toBe(false);
      }
      expect(overlap(many.mixPrev, many.mixNext)).toBe(false);
    }
  });
});
