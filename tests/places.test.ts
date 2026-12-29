/** James, 2026-12-29: visit earlier worlds, and an achievement list for each. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { worldProgress } from '../src/save/achievements';
import { bigHatch, eggReady } from '../src/save/hatch';
import { visit } from '../src/save/places';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard } from '../src/sim/board';

const data = loadGameData();
const snow: SaveData = {
  ...defaultSave(), world: 2, worldsSeen: 2, fightLevel: 110, coins: 90, best: { ice: 9 }, stars: 5, luckyEggs: 3,
  found: ['thumpadon:10', 'thumpadon_frost:10'], board: { cols: 1, rows: 1, cells: [{ kind: 'ice', level: 9 }] },
};

describe('visiting worlds', () => {
  const cave = bigHatch(snow, data)!;
  it('a hatch leaves the old world as it was, and going back finds it', () => {
    const back = visit(cave, data, 2);
    expect(back).toMatchObject({ world: 2, worldsSeen: 3, coins: 90, fightLevel: 110, best: { ice: 9 }, stars: 5, luckyEggs: 3 });
    expect(back.board!.cells.filter(Boolean)).toEqual([{ kind: 'ice', level: 9 }]);
    expect(visit({ ...back, coins: 100 }, data, 3)).toMatchObject({ world: 3, coins: 0, fightLevel: 1 });
    expect(visit(visit({ ...back, coins: 100 }, data, 3), data, 2).coins).toBe(100);
  });
  it('a world with nothing kept starts fresh, and one not reached stays shut', () => {
    // A finished world with nothing kept: a new start, at the fight level an old version could first leave it (restore.test.ts).
    expect(visit(cave, data, 1)).toMatchObject({ world: 1, coins: 0, fightLevel: 51, best: {} });
    expect(visit(cave, data, 4)).toBe(cave);
    expect(visit(cave, data, 3)).toBe(cave);
  });
  it('has no rainbow egg in a world he has already left', () => {
    expect(eggReady({ ...visit(cave, data, 2), fightLevel: 99 }, data)).toBe(false);
    expect(eggReady(snow, data)).toBe(true);
  });
  it('is kept in the save', () => {
    const away = visit(cave, data, 2);
    expect(migrateSave(JSON.parse(JSON.stringify(away)))).toEqual(away);
    expect(migrateSave({ places: { x: 1, '99': {}, __proto__: {} } })!.places).toEqual({});
  });
});

describe('achievements', () => {
  it('counts every character, a crown per kind and the giants', () => {
    const none = worldProgress(defaultSave(), data, 1);
    expect(none).toMatchObject({ done: 0, percent: 0 });
    expect(none.kinds).toHaveLength(10);
    const all = {
      found: none.kinds.flatMap((k) => Array.from({ length: 10 }, (_, i) => `${k.kind}:${i + 1}`)).concat(none.giants.map((g) => `${g.id}:10`)),
      champions: none.kinds.map((k) => k.kind),
    };
    expect(worldProgress(all, data, 1)).toMatchObject({ done: none.total, percent: 100 });
    expect(worldProgress({ ...all, champions: all.champions.slice(1) }, data, 1).percent).toBeLessThan(100);
  });
});
