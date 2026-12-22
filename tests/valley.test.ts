import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { MAX_FRIENDS, residentAt, valleyOpen, valleyResidents } from '../src/render/valley';
import { defaultSave, type SaveData } from '../src/save/types';

const data = loadGameData();
const giants = [...data.full.secret.forms, data.full.secret.finale].map((f) => f.id);
const everything: SaveData = {
  ...defaultSave(),
  found: [...giants.map((g) => `${g}:10`), ...['fire', 'water', 'ice', 'lava'].flatMap((k) => Array.from({ length: 10 }, (_, i) => `${k}:${i + 1}`))],
  champions: ['fire', 'water', 'earth', 'air', 'ice', 'lava', 'yeti'], mega: { thumpadon: 8 }, buddies: ['thumpadon'], requestsDone: 500, world: 2, worldsSeen: 2,
};

describe('Giant Valley', () => {
  it('opens with the first giant', () => {
    expect(valleyOpen(defaultSave(), data)).toBe(false);
    expect(valleyOpen({ ...defaultSave(), found: ['fire:10'] }, data)).toBe(false);
    expect(valleyOpen({ ...defaultSave(), found: ['thumpadon:10'] }, data)).toBe(true);
  });
  it('one giant stands in the middle of the screen', () => {
    const { residents, width } = valleyResidents({ ...defaultSave(), found: ['thumpadon:10'] }, data, 1700);
    expect(width).toBe(1700);
    expect(residents).toHaveLength(1);
    expect(residents[0]).toMatchObject({ type: 'giant', kind: 'thumpadon', x: 850 });
  });
  it('has every giant of every world, champion, baby and friend, all inside it, giants never on top of each other', () => {
    for (const view of [1600, 1730, 2600]) {
      const { residents, width } = valleyResidents(everything, data, view);
      const of = (type: string) => residents.filter((r) => r.type === type);
      expect(of('giant').map((r) => r.kind)).toEqual(giants);
      expect(of('champion')).toHaveLength(7);
      expect(of('baby')).toHaveLength(1);
      expect(of('friend')).toHaveLength(MAX_FRIENDS);
      for (const r of residents) {
        expect(r.x - r.h * 0.3).toBeGreaterThan(0);
        expect(r.x + r.h * 0.3).toBeLessThan(width);
        expect(r.y).toBeLessThan(1190);
        expect(r.y - r.h).toBeGreaterThan(130);
      }
      const xs = of('giant').map((r) => r.x);
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(500);
    }
  });
  it('grows by one friend for every three wishes, and who moved in stays', () => {
    const friends = (requestsDone: number) => valleyResidents({ ...everything, requestsDone }, data, 1700).residents.filter((r) => r.type === 'friend').map((r) => `${r.kind}:${r.level}`);
    expect(friends(2)).toEqual([]);
    expect(friends(3)).toHaveLength(1);
    expect(friends(30).slice(0, 9)).toEqual(friends(27));
    expect(friends(500).some((f) => f.startsWith('thumpadon') || f.endsWith(':10'))).toBe(false);
  });
  it('a tap finds the one in front', () => {
    const { residents } = valleyResidents(everything, data, 1700);
    residents.forEach((r, i) => expect(residentAt(residents, r.x, r.y - 5)).toBeGreaterThanOrEqual(i));
    expect(residentAt(residents, 10, 10)).toBe(-1);
  });
});
