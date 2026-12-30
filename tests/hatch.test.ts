import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { worldView } from '../src/data/worlds';
import { rainbowEggTest } from '../src/save/debug';
import { bossCoins, bigHatch, eggReady, fightStomp, hatchesTwo, levelEggs, luckyRules, saleRules, sellCoins } from '../src/save/hatch';
import { createSaveStore, type BlobStore } from '../src/save/saveStore';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard, eggLevel, gridForFightLevel } from '../src/sim/board';
import { enemyStrength, pieceFightPower } from '../src/sim/fight';
import { rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const board = createBoard(5, 5);
board.cells[0] = { kind: 'thumpadon', level: 10, mega: 8 };
const ready: SaveData = {
  ...defaultSave(), losses: 2, fightLevel: 114, stars: 63, coins: 9000, luckyEggs: 4, lastGift: '2026-12-22', champions: ['fire', 'lava'], mega: { thumpadon: 8 },
  best: { fire: 10, water: 9 }, found: ['fire:1', 'fire:10', 'thumpadon:10'], board, requestsDone: 12, friendMerges: 9,
  requests: [{ type: 'win', kind: '', level: 0, count: 1, progress: 1, face: 'fire:1' }, null, null],
};

describe('the rainbow egg', () => {
  it('is there with the giant found and fight level 100 beaten, and not before', () => {
    expect(eggReady(ready, data)).toBe(true);
    expect(eggReady({ ...ready, fightLevel: 101 }, data)).toBe(true);
    expect(eggReady({ ...ready, fightLevel: 100 }, data)).toBe(false);
    expect(eggReady({ ...ready, found: ['fire:10'] }, data)).toBe(false);
    expect(eggReady(defaultSave(), data)).toBe(false);
  });
  it('in Snowy Peaks wants Frostadon, and the last world has none', () => {
    const snow = { ...ready, world: 2 };
    expect(eggReady(snow, data)).toBe(false);
    expect(eggReady({ ...snow, found: [...ready.found, 'thumpadon_frost:10'] }, data)).toBe(true);
    const found = data.full.secret.forms.map((f) => `${f.id}:10`);
    expect(eggReady({ ...ready, world: data.worlds.length, found }, data)).toBe(false);
  });
});

describe('Baby Cosmodon\'s power', () => {
  it('is a stomp of 15% at the start of every fight, only when he is there', () => {
    expect(fightStomp(ready, data)).toBe(0);
    expect(fightStomp({ ...ready, buddies: ['thumpadon', 'thumpadon_dino'] }, data)).toBe(0);
    expect(fightStomp({ ...ready, buddies: ['thumpadon', 'thumpadon_star'] }, data)).toBe(0.15);
  });
});

describe('Baby Robodon\'s power', () => {
  const rules = rulesFromData(data);
  it('makes 3 eggs in 10 lucky instead of 2, only when he is there', () => {
    expect(luckyRules(rules, ready, data)).toBe(rules);
    expect(luckyRules(rules, { ...ready, buddies: ['thumpadon_star'] }, data)).toBe(rules);
    expect(luckyRules(rules, { ...ready, buddies: ['thumpadon_robot'] }, data).egg.luckyChance).toBeCloseTo(0.3);
    expect(rules.egg.luckyChance).toBe(0.2);
  });
});

describe('the powers of the newest babies', () => {
  const rules = rulesFromData(data);
  const with_ = (id: string): SaveData => ({ ...ready, buddies: [id] });
  it('Baby Marsadon doubles what a boss pays, and only a boss', () => {
    expect(bossCoins(with_('thumpadon_mars'), data, true, 100)).toBe(100);
    expect(bossCoins(with_('thumpadon_mars'), data, false, 100)).toBe(0);
    expect(bossCoins(ready, data, true, 100)).toBe(0);
  });
  it('Baby Sugadon takes a quarter off the shop', () => {
    expect(saleRules(rules, ready, data)).toBe(rules);
    expect(saleRules(rules, with_('thumpadon_candy'), data).shop.creatureMultiplier).toBeCloseTo(rules.shop.creatureMultiplier * 0.75);
  });
  it('Baby Astrodon sells for twice the coins', () => {
    expect([sellCoins(ready, data, 100), sellCoins(with_('thumpadon_space'), data, 100)]).toEqual([100, 200]);
  });
  it('Baby Solardon leaves a lucky egg every third level', () => {
    expect([1, 2, 3, 6].map((l) => levelEggs(with_('thumpadon_sun'), data, l))).toEqual([0, 0, 1, 1]);
    expect(levelEggs(ready, data, 3)).toBe(0);
  });
});

describe('the Big Hatch', () => {
  const after = bigHatch(ready, data)!;
  it('keeps what he collected and starts the rest again in the next world', () => {
    for (const key of ['found', 'champions', 'mega', 'stars', 'luckyEggs', 'lastGift', 'requestsDone', 'friendMerges'] as const) expect(after[key]).toEqual(ready[key]);
    expect(after).toMatchObject({ world: 2, worldsSeen: 2, hatches: 1, buddies: ['thumpadon'], best: {}, fightLevel: 1, losses: 0, coins: 0, requests: [null, null, null] });
    expect(after.board).toEqual(createBoard(4, 4));
    expect(migrateSave(JSON.parse(JSON.stringify(after)))).toEqual(after);
  });
  it('cannot be done twice from one egg', () => {
    expect(bigHatch(after, data)).toBeNull();
    expect(bigHatch(defaultSave(), data)).toBeNull();
  });
  it('makes him twice as strong, with a bigger first board and closer eggs; the enemies grow into it', () => {
    const [meadow, snow] = [rulesFromData(data), rulesFromData(data, 2)];
    expect(pieceFightPower({ kind: 'water', level: 5 }, snow)).toBe(2 * pieceFightPower({ kind: 'water', level: 5 }, meadow));
    expect(pieceFightPower({ kind: 'thumpadon_tidal', level: 10, mega: 8 }, snow)).toBe(2 * pieceFightPower({ kind: 'thumpadon_tidal', level: 10, mega: 8 }, meadow));
    // Twice the Meadow's, on a curve 0.4 high against the Meadow's 0.5.
    expect(enemyStrength(35, snow) / enemyStrength(35, meadow)).toBeCloseTo(1.6);
    expect(enemyStrength(5, snow)).toBeCloseTo(1.25 * enemyStrength(5, meadow));
    expect(eggLevel('water', { water: 6 }, snow, false)).toBe(5);
    expect(eggLevel('water', { water: 6 }, meadow, false)).toBe(4);
    const view = worldView(data, 2);
    expect([1, 5, 8, 100].map((l) => gridForFightLevel(view.board.start, view.board.growth, l))).toEqual([{ cols: 4, rows: 4 }, { cols: 4, rows: 4 }, { cols: 5, rows: 4 }, { cols: 7, rows: 7 }]);
    expect(worldView(view, 1).board).toEqual(data.board);
    expect(worldView(view, 1).eggs).toEqual(data.eggs);
  });
});

describe('helpers', () => {
  it('Baby Thumpadon hatches two eggs, and only he does', () => {
    expect(hatchesTwo(bigHatch(ready, data)!)).toBe(true);
    expect(hatchesTwo(ready)).toBe(false);
    expect(hatchesTwo({ ...ready, buddies: ['thumpadon_frost'] })).toBe(false);
  });
  it('the grown-up button makes the egg appear and never lowers a fight level', () => {
    expect(eggReady(rainbowEggTest(defaultSave(), data), data)).toBe(true);
    expect(rainbowEggTest(ready, data).fightLevel).toBe(114);
  });
  it('broken stored values are put right', () => {
    expect(migrateSave({ hatches: -2, buddies: ['thumpadon', 'thumpadon', 7, '<b>'] })).toMatchObject({ hatches: 0, buddies: ['thumpadon'] });
    expect(migrateSave({})).toMatchObject({ hatches: 0, buddies: [] });
  });
});

function memory(): BlobStore & { map: Map<string, unknown>; broken: RegExp | null } {
  const map = new Map<string, unknown>();
  const self = {
    map,
    broken: null as RegExp | null,
    get: async (key: string) => map.get(key),
    set: async (key: string, value: unknown) => {
      if (self.broken?.test(key)) throw new Error('full');
      map.set(key, value);
    },
  };
  return self;
}
async function playing(save: SaveData) {
  const mem = memory();
  const open = async () => {
    const store = createSaveStore(mem, mem, () => undefined);
    await store.loadProfiles();
    return store;
  };
  const store = await open();
  const player = (await store.addPlayer('fire'))!;
  await store.select(player.id);
  store.save(save);
  await store.flush();
  return { mem, open, store, id: player.id };
}

describe('hatching and undoing on the device', () => {
  const after = bigHatch(ready, data)!;
  it('is still there after a restart, and undo brings back exactly the old game, once', async () => {
    const { open, store, id } = await playing(ready);
    expect(await store.beforeHatch()).toBeNull();
    expect(await store.hatch(ready, after)).toBe(true);
    const again = await open();
    expect(await again.select(id)).toEqual(after);
    expect(await again.beforeHatch()).toEqual(ready);
    expect(await again.undoHatch()).toEqual(ready);
    expect(await again.undoHatch()).toBeNull();
    expect(await (await open()).select(id)).toEqual(ready);
  });
  it('does not hatch when the copy cannot be written: the old game stays', async () => {
    const { mem, open, store, id } = await playing(ready);
    mem.broken = /beforehatch/;
    expect(await store.hatch(ready, after)).toBe(false);
    expect(await (await open()).select(id)).toEqual(ready);
  });
  it('does not lose the old game when only the new save fails', async () => {
    const { mem, open, store, id } = await playing(ready);
    mem.broken = /save\.[^.]*$/;
    expect(await store.hatch(ready, after)).toBe(false);
    mem.broken = null;
    expect(await (await open()).select(id)).toEqual(ready);
  });
  it('belongs to one player only', async () => {
    const { store } = await playing(ready);
    await store.hatch(ready, after);
    const other = (await store.addPlayer('water'))!;
    expect(await store.select(other.id)).toEqual(defaultSave());
    expect(await store.beforeHatch()).toBeNull();
    expect(await store.undoHatch()).toBeNull();
  });
});
