import { describe, expect, it } from 'vitest';
import { WORLD_H, type Rect } from '../src/render/feel';
import { shopLayout, slotOf, SHOP_CARD_H } from '../src/render/shop';

const overlap = (a: Rect, b: Rect): boolean =>
  a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;

describe('shopLayout', () => {
  for (const w of [1600, 2200, 2597, 2800]) {
    it(`fits, with big touch targets and no overlaps at width ${w}`, () => {
      const count = 4 + 60;
      const l = shopLayout(w, count, 4);
      expect(l.cols).toBeGreaterThanOrEqual(3);
      expect(l.pages).toBeGreaterThan(1);
      for (const r of [l.back, l.prev, l.next]) {
        expect(r.w).toBeGreaterThanOrEqual(110);
        expect(r.h).toBeGreaterThanOrEqual(110);
        expect(r.x - r.w / 2).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
      }
      expect(overlap(l.prev, l.next)).toBe(false);
      const rects: Rect[] = [];
      for (let i = 0; i < count; i++) {
        const c = l.cardFor(i)!;
        if (c.page !== 0) continue;
        rects.push(c.rect);
        expect(c.rect.h).toBe(SHOP_CARD_H);
        expect(c.rect.h).toBeGreaterThanOrEqual(150);
        expect(c.rect.w).toBeGreaterThanOrEqual(110);
        expect(c.rect.x - c.rect.w / 2).toBeGreaterThanOrEqual(l.prev.x + l.prev.w / 2);
        expect(c.rect.x + c.rect.w / 2).toBeLessThanOrEqual(l.next.x - l.next.w / 2);
        expect(c.rect.y - c.rect.h / 2).toBeGreaterThanOrEqual(l.plaque.y + l.plaque.h / 2);
        expect(c.rect.y + c.rect.h / 2).toBeLessThanOrEqual(WORLD_H - 80);
        expect(overlap(c.rect, l.back)).toBe(false);
        expect(overlap(c.rect, l.prev)).toBe(false);
        expect(overlap(c.rect, l.next)).toBe(false);
      }
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i]!, rects[j]!)).toBe(false);
      expect(overlap(l.back, l.plaque)).toBe(false);
      expect(overlap(l.plaque, l.jar)).toBe(false);
      expect(l.jar.x + l.jar.w / 2).toBeLessThanOrEqual(w);
    });
  }
  it('the four eggs share the first row and creatures start on a fresh row', () => {
    const l = shopLayout(1600, 10, 4);
    const eggs = [0, 1, 2, 3].map((i) => l.cardFor(i)!.rect.y);
    expect(new Set(eggs).size).toBe(1);
    expect(l.cardFor(4)!.rect.y).toBeGreaterThan(eggs[0]!);
    expect(slotOf(4, 4, 5)).toBe(5);
    expect(slotOf(3, 4, 5)).toBe(3);
  });
  it('has one page for few items and null for out of range', () => {
    const l = shopLayout(1600, 5, 4);
    expect(l.pages).toBe(1);
    expect(l.cardFor(5)).toBeNull();
    expect(l.cardFor(-1)).toBeNull();
  });
});
