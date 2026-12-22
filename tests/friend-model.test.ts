import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { CARD_H, CARD_W, friendCardLayout, wishPicture, wishRecipe } from '../src/render/friendModel';
import { WORLD_H, type Rect } from '../src/render/feel';
import type { Request } from '../src/sim/requests';
import { rulesFromData } from '../src/sim/rules';

const rules = rulesFromData(loadGameData());
const req = (type: Request['type'], kind: string, level: number): Request => ({ type, kind, level, count: 1, progress: 0, face: '' });

describe('a wish in pictures', () => {
  it('a giant to feed is drawn as the giant he is, not at the Mega level asked for', () => {
    expect(wishPicture(req('feed', 'thumpadon', 2), rules, true)).toEqual({ type: 'feed', kind: 'thumpadon', level: 10 });
  });
  it('a boss wish shows the boss waiting at that fight', () => {
    const w = wishPicture(req('boss', '', 20), rules, false);
    expect(w.kind).not.toBe('');
    expect(wishPicture(req('boss', '', 50), rules, true).kind).toMatch(/^thumpadon/);
  });
  it('shows how to make it: an egg, a pair, or two parents', () => {
    const best = { fire: 6, water: 6 };
    expect(wishRecipe(req('make', 'fire', 4), best, rules)).toEqual({ type: 'egg' });
    expect(wishRecipe(req('make', 'fire', 6), best, rules)).toEqual({ type: 'pair', left: { kind: 'fire', level: 5 }, right: { kind: 'fire', level: 5 } });
    expect(wishRecipe(req('find', 'steam', 5), best, rules)).toEqual({ type: 'pair', left: { kind: 'fire', level: 4 }, right: { kind: 'water', level: 4 } });
    expect(wishRecipe(req('champion', 'fire', 10), best, rules)).toMatchObject({ left: { level: 10 }, right: { level: 10 } });
    for (const type of ['win', 'boss'] as const) expect(wishRecipe(req(type, '', 0), best, rules)).toBeNull();
  });
});

describe('the friend card', () => {
  const overlap = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  it('fits every screen with big buttons and nothing on top of anything', () => {
    expect(CARD_H).toBeLessThanOrEqual(WORLD_H - 80);
    for (let w = 1600; w <= 2800; w += 100) {
      const l = friendCardLayout(w);
      expect(CARD_W).toBeLessThanOrEqual(w - 80);
      const parts = [l.friend, l.wish, l.close, l.swap, l.recipe, l.pips, l.reward];
      for (const r of parts) {
        expect(Math.abs(r.x - l.paper.x) + r.w / 2).toBeLessThanOrEqual(CARD_W / 2);
        expect(Math.abs(r.y - l.paper.y) + r.h / 2).toBeLessThanOrEqual(CARD_H / 2);
      }
      for (const b of [l.close, l.swap]) {
        expect(b.w).toBeGreaterThanOrEqual(110);
        for (const other of parts) if (other !== b) expect(overlap(b, other)).toBe(false);
      }
    }
  });
});
