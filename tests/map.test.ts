import { describe, expect, it } from 'vitest';
import { clampScroll, mapNodes, mapScrollFor, mapWorldWidth, MAP_SPACING } from '../src/render/map';

describe('mapNodes', () => {
  it('level 1: current first, 12+ locked ahead, no done', () => {
    const n = mapNodes(1);
    expect(n[0]).toMatchObject({ level: 1, state: 'current' });
    expect(n.filter((x) => x.state === 'done')).toHaveLength(0);
    expect(n.filter((x) => x.state === 'locked').length).toBeGreaterThanOrEqual(12);
  });
  it('states follow the current level and start 6 behind', () => {
    const n = mapNodes(15);
    expect(n[0]!.level).toBe(9);
    for (const x of n) expect(x.state).toBe(x.level < 15 ? 'done' : x.level === 15 ? 'current' : 'locked');
    expect(n.filter((x) => x.state === 'current')).toHaveLength(1);
  });
  it('bosses are every 10 levels and the next boss is always shown', () => {
    for (const cur of [1, 5, 9, 10, 11, 29, 30, 57]) {
      const n = mapNodes(cur);
      for (const x of n) expect(x.boss).toBe(x.level % 10 === 0);
      const nextBoss = Math.ceil((cur + 1) / 10) * 10;
      expect(n[n.length - 1]!.level).toBeGreaterThanOrEqual(nextBoss);
      expect(n.some((x) => x.boss && x.level >= cur)).toBe(true);
    }
  });
  it('endless levels work', () => {
    const n = mapNodes(57);
    expect(n[0]!.level).toBe(51);
    expect(n.find((x) => x.state === 'current')!.level).toBe(57);
    expect(n.some((x) => x.level === 60 && x.boss)).toBe(true);
  });
  it('nodes are well spaced, big enough to tap and wind up and down', () => {
    for (const cur of [1, 7, 10, 57]) {
      const n = mapNodes(cur);
      for (let i = 1; i < n.length; i++) {
        expect(Math.hypot(n[i]!.x - n[i - 1]!.x, n[i]!.y - n[i - 1]!.y)).toBeGreaterThanOrEqual(160);
        expect(n[i]!.x - n[i - 1]!.x).toBe(MAP_SPACING);
      }
      for (const x of n) {
        expect(x.size).toBeGreaterThanOrEqual(110);
        expect(x.y - x.size / 2).toBeGreaterThanOrEqual(190);
        expect(x.y + x.size / 2).toBeLessThanOrEqual(1200);
      }
      expect(Math.max(...n.map((x) => x.y)) - Math.min(...n.map((x) => x.y))).toBeGreaterThan(100);
    }
  });
});

describe('mapScrollFor', () => {
  it('puts the current node near the left third', () => {
    const view = 1600;
    const n = mapNodes(15);
    const cur = n.find((x) => x.state === 'current')!;
    const s = mapScrollFor(15, view);
    expect(cur.x - s).toBeGreaterThan(0);
    expect(cur.x - s).toBeLessThanOrEqual(view / 2);
    expect(s).toBeLessThanOrEqual(mapWorldWidth(n) - view);
  });
  it('never scrolls before the start and clamps', () => {
    expect(mapScrollFor(1, 1600)).toBe(0);
    expect(clampScroll(-50, 5000, 1600)).toBe(0);
    expect(clampScroll(9999, 5000, 1600)).toBe(3400);
    expect(clampScroll(50, 1000, 1600)).toBe(0);
  });
  it('the world is wider than a normal screen', () => {
    expect(mapWorldWidth(mapNodes(1))).toBeGreaterThan(2800);
  });
});
