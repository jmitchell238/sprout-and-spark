import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import type { GameData } from '../src/data/schema';
import { crossCheck } from '../src/data/validators';
import { backgroundFor, worldView } from '../src/data/worlds';
import { allArtKeys, artKey } from '../src/render/artKey';
import { bookLayout, bookPages, nextBookWorld } from '../src/render/book';
import { projectileStyle } from '../src/render/feel';
import { slotEntry, strongAgainst } from '../src/render/journal';
import { bookKeys, placeMegaTest, placeSecretPair, setWorld, unlockBook } from '../src/save/debug';
import { milestoneLabel } from '../src/save/playLog';
import { defaultSave, migrateSave, WORLD_COUNT } from '../src/save/types';
import { createBoard, dragMerge, secretResult, sellPrice, spawnEggs, tapMerge, type Board, type Cell } from '../src/sim/board';
import { creaturePower, enemyTeamFor, simulateFight, strengthMultiplier } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';
import { shopShelves } from '../src/sim/shop';

const data = loadGameData();
const snow = worldView(data, 2);
const rules = rulesFromData(data, 2);
const meadow = rulesFromData(data);
const ICE = ['ice', 'water', 'earth', 'air'];

const boardOf = (...cells: Cell[]): Board => ({ cols: cells.length, rows: 1, cells });

describe('world data', () => {
  it('has all eight worlds, and the save knows how many', () => {
    expect(data.worlds.map((w) => [w.id, w.elements])).toEqual([
      ['meadow', ['fire', 'water', 'earth', 'air']],
      ['snow', ICE],
      ['crystal', ['fire', 'water', 'crystal', 'air']],
      ['moon', ['fire', 'water', 'earth', 'moon']],
      ['dino', ['fire', 'dino', 'earth', 'air']],
      ['star', ['fire', 'water', 'star', 'air']],
      ['robot', ['fire', 'water', 'earth', 'robot']],
      ['candy', ['fire', 'candy', 'earth', 'air']],
      ['space', ['fire', 'water', 'earth', 'space']],
      ['sun', ['sun', 'water', 'earth', 'air']],
      ['mars', ['fire', 'water', 'mars', 'air']],
      ['saturn', ['fire', 'saturn', 'earth', 'air']],
    ]);
    expect(data.worlds.length).toBe(WORLD_COUNT);
    expect(data.world).toBe(1);
    expect(crossCheck(snow)).toEqual([]);
  });

  it('a view holds only what its world has, and can be turned back', () => {
    expect(snow.world).toBe(2);
    expect(snow.elements.elements.map((e) => e.id)).toEqual(ICE);
    expect(snow.creatures.creatures).toHaveLength(40);
    expect(snow.mixes.mixes.map((m) => m.result)).toEqual(['slush', 'yeti', 'aurora', 'mud', 'rain_cloud', 'dust_bunny']);
    expect(snow.creatures.hybrids.map((h) => h.id).sort()).toEqual(['aurora', 'dust_bunny', 'mud', 'rain_cloud', 'slush', 'yeti']);
    expect(worldView(snow, 1).elements.elements.map((e) => e.id)).toEqual(data.elements.elements.map((e) => e.id));
    expect(worldView(data, 1)).toBe(data);
    expect(worldView(data, 99).world).toBe(WORLD_COUNT);
    expect(worldView(data, Number.NaN).world).toBe(1);
  });

  it('uses the snowy board background in world 2 only, and today\'s everywhere else', () => {
    expect(backgroundFor(data, 'board')).toBe('board');
    expect(backgroundFor(snow, 'board')).toBe('board_snow');
    for (const screen of ['title', 'shop']) expect(backgroundFor(snow, screen)).toBe(screen);
  });
});

describe('world 2 rules', () => {
  it('ice takes fire\'s place on the wheel', () => {
    expect(rules.beats).toEqual({ water: 'ice', ice: 'earth', earth: 'air', air: 'water' });
    expect(meadow.beats).toEqual({ water: 'fire', fire: 'earth', earth: 'air', air: 'water' });
    expect(strengthMultiplier('water', 'ice', rules)).toBe(1.5);
    expect(strengthMultiplier('ice', 'earth', rules)).toBe(1.5);
    expect(strengthMultiplier('ice', 'water', rules)).toBe(1);
    expect(strongAgainst(snow, 'water')).toEqual([{ kind: 'ice', level: 1 }]);
  });

  it('ice mixes make slush, yeti and aurora; ice creatures are elements', () => {
    for (const [other, result] of [['water', 'slush'], ['earth', 'yeti'], ['air', 'aurora']] as const) {
      const r = tapMerge(boardOf({ kind: 'ice', level: 2 }, { kind: other, level: 2 }), 0, rules);
      expect(r.board.cells[0]).toEqual({ kind: result, level: 3 });
    }
    expect(creaturePower('ice', 3, rules)).toBe(4);
    expect(creaturePower('slush', 1, rules)).toBe(1.5);
    expect(sellPrice({ kind: 'ice', level: 4 }, rules)).toBe(16);
    expect(sellPrice({ kind: 'yeti', level: 4 }, rules)).toBe(24);
  });

  it('eggs hatch the four elements of the world, from the same rng draws', () => {
    const rng = mulberry32(3);
    let board = createBoard(7, 7);
    for (let i = 0; i < 49; i++) board = spawnEggs(board, rng, { ice: 6 }, rules).board;
    expect(new Set(board.cells.map((c) => c!.kind))).toEqual(new Set(ICE));
    expect(board.cells.filter((c) => c!.kind === 'ice').every((c) => c!.level >= 3 && c!.level <= 6)).toBe(true);
    const a = spawnEggs(createBoard(4, 3), mulberry32(8), {}, rules).board.cells[0]!;
    const b = spawnEggs(createBoard(4, 3), mulberry32(8), {}, meadow).board.cells[0]!;
    expect(a.kind).toBe(b.kind === 'fire' ? 'ice' : b.kind);
  });

  it('enemy teams are the same fights with ice for fire', () => {
    for (const level of [4, 10, 29, 37, 60, 120]) {
      const want = enemyTeamFor(level, meadow);
      const got = enemyTeamFor(level, rules);
      expect(got.enemies.map((e) => e.kind)).toEqual(want.enemies.map((e) => (e.kind === 'fire' ? 'ice' : e.kind)));
      // The same share each, for a team that has grown into this world.
      const sum = (t: typeof want): number => t.enemies.reduce((n, e) => n + e.power, 0);
      expect(sum(got) / sum(want)).toBeCloseTo((1 + Math.min(1, level / 20)) * (level <= 5 ? 1 : 0.8), 1);
    }
  });

  it('its bigger first board has an enemy in every cell from the first fight', () => {
    expect(enemyTeamFor(1, rules).enemies).toHaveLength(16);
    expect(enemyTeamFor(1, meadow).enemies).toHaveLength(12);
  });

  it('water is strong against ice in a fight', () => {
    const r = simulateFight(boardOf({ kind: 'water', level: 5 }), 30, mulberry32(1), rules);
    const strong = r.events.find((e) => e.type === 'hit' && e.side === 'player' && e.strong);
    expect(strong).toBeDefined();
  });

  it('only giants whose parents can be made there occur; unlocked players keep them', () => {
    expect(snow.secret.forms.map((f) => f.id)).toEqual(['thumpadon_frost', 'thumpadon_tidal', 'thumpadon_grove']);
    expect(snow.secret.unlock).toBe('thumpadon_frost');
    const water = { kind: 'water', level: 10, champion: true as const };
    const rain = { kind: 'rain_cloud', level: 10, champion: true as const };
    expect(secretResult(water, rain, rules, false)).toBeNull();
    expect(secretResult(water, rain, rules, true)).toBe('thumpadon_tidal');
    expect(secretResult({ kind: 'thumpadon_tidal', level: 10 }, { kind: 'thumpadon_grove', level: 10 }, rules, true)).toBe('thumpadon_prism');
    const ice = { kind: 'ice', level: 10, champion: true as const };
    expect(dragMerge(boardOf(ice, { kind: 'slush', level: 10, champion: true }), 0, 1, rules, true).events).toEqual([]);
    for (let level = 40; level <= 120; level += 10) expect(['thumpadon_frost', 'thumpadon_tidal', 'thumpadon_grove', 'thumpadon_prism']).toContain(enemyTeamFor(level, rules, true).enemies[0]!.kind);
  });

  it('a world can have its own unlock giant, set in one place in worlds.json', () => {
    const d = structuredClone(data);
    d.worlds[1]!.unlockGiant = 'thumpadon_grove';
    expect(worldView(d, 2).secret.unlock).toBe('thumpadon_grove');
  });

  it('the shop sells only what this world has', () => {
    const s = shopShelves(['fire:3', 'ice:2', 'water:4', 'steam:1', 'slush:1', 'mud:4'], { ice: 5 }, rules);
    expect(s.elements.map((e) => e.element)).toEqual(ICE);
    expect(s.elements[0]!.creatures.map((c) => c.level)).toEqual([2]);
    expect(s.elements[1]!.creatures.map((c) => c.level)).toEqual([4]);
    expect(s.mixes.map((m) => m.kind)).toEqual(['slush', 'mud']);
  });
});

describe('world 2 book and art', () => {
  it('has pictures and journal entries for every new creature', () => {
    for (const id of ICE.slice(0, 1)) for (let l = 1; l <= 10; l++) expect(allArtKeys()).toContain(artKey(id, l));
    for (const id of ['slush', 'yeti', 'aurora']) for (const l of [1, 4, 7, 10]) expect(allArtKeys()).toContain(artKey(id, l));
    const names = bookPages(snow).filter((p) => p.id === 'ice' || p.id === 'mix1').flatMap((p) => p.slots.map((s) => slotEntry(snow, s).name));
    expect(names).toEqual(['Flake', 'Shiver', 'Snowball', 'Waddle', 'Frostkit', 'Tusker', 'Snowpaw', 'Frostwing', 'Frostmammoth', 'Blizzard Bear', 'Slushy', 'Chilly Squid', 'Frost Squid', 'Kraken King', 'Snowpal', 'Yeti Cub', 'Big Yeti', 'Yeti King', 'Snowpuff', 'Frostling', 'Frost Dragon', 'Aurora Dragon']);
  });

  it('has its own pages, and a secret page with only its giants once unlocked', () => {
    expect(bookPages(snow).map((p) => p.id)).toEqual([...ICE, 'mix1', 'mix2']);
    const secret = bookPages(snow, new Set(['thumpadon_frost:10'])).at(-1)!;
    expect(secret.slots.map((s) => s.kind)).toEqual(['thumpadon_frost', 'thumpadon_tidal', 'thumpadon_grove', 'thumpadon_prism']);
    expect(secret.tab.kind).toBe('thumpadon_frost');
  });

  it('the flip button goes round the worlds reached, and is not there for one', () => {
    expect(nextBookWorld(1, 1)).toBeNull();
    expect(nextBookWorld(1, 2)).toBe(2);
    expect(nextBookWorld(2, 2)).toBe(1);
  });

  it('the flip button fits the top row, and nothing changes without it', () => {
    for (const w of [1600, 1727, 2200, 2800]) {
      for (const tabs of [6, 7]) {
        expect(bookLayout(w, tabs, 10, 5, 2)).toEqual(bookLayout(w, tabs, 10, 5, 2, false, false, false));
        expect(bookLayout(w, tabs, 10, 5, 2).flip).toBeUndefined();
        const l = bookLayout(w, tabs, 10, 5, 2, false, false, true);
        const row = [l.back, l.flip!, ...l.tabs, l.progress];
        for (const r of [l.flip!, ...l.tabs]) expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(110);
        for (let i = 1; i < row.length; i++) expect(row[i]!.x - row[i]!.w / 2).toBeGreaterThanOrEqual(row[i - 1]!.x + row[i - 1]!.w / 2);
      }
    }
  });

  it('new shots have their own looks', () => {
    const looks = ['ice', 'slush', 'yeti', 'aurora'].map((k) => projectileStyle(k));
    for (const look of looks) expect(look).not.toEqual(projectileStyle('nothing'));
    expect(new Set(looks.map((l) => JSON.stringify(l))).size).toBe(4);
    expect(looks[0]).not.toEqual(projectileStyle('fire'));
  });

  it('play log names the new creatures whatever world is open', () => {
    expect(milestoneLabel('found:slush:4', data)).toBe('Found Chilly Squid (slush:4)');
    expect(milestoneLabel('champion:ice', data)).toBe('Blizzard Bear became champion');
  });
});

describe('world in the save', () => {
  it('old saves are world 1; corrupt and unknown worlds are made safe', () => {
    expect(defaultSave()).toMatchObject({ world: 1, worldsSeen: 1 });
    for (const bad of [undefined, 0, -2, 1.5, '2', null, {}]) expect(migrateSave({ world: bad })).toMatchObject({ world: 1, worldsSeen: 1 });
    expect(migrateSave({ world: 2 })).toMatchObject({ world: 2, worldsSeen: 2 });
    expect(migrateSave({ world: 99 })).toMatchObject({ world: WORLD_COUNT, worldsSeen: WORLD_COUNT });
    expect(migrateSave({ world: 1, worldsSeen: 2 })).toMatchObject({ world: 1, worldsSeen: 2 });
    expect(migrateSave({ world: 1, worldsSeen: 'x' })).toMatchObject({ worldsSeen: 1 });
  });

  it('changing world keeps the collection and clears what cannot exist there', () => {
    const cells: Cell[] = [{ kind: 'fire', level: 4 }, { kind: 'water', level: 2 }, { kind: 'steam', level: 3 }, { kind: 'mud', level: 3 }, { kind: 'thumpadon', level: 10 }, { kind: 'thumpadon_tidal', level: 10, mega: 2 }, null];
    const save = { ...defaultSave(), best: { fire: 8, water: 2 }, found: ['fire:4'], coins: 7, board: { cols: 7, rows: 1, cells } };
    const next = setWorld(save, data, 2);
    expect(next).toMatchObject({ world: 2, worldsSeen: 2, best: { fire: 8, water: 2 }, found: ['fire:4'], coins: 7 });
    const kept = next.board!.cells.filter((c) => c !== null).map((c) => c!.kind);
    expect(kept).toEqual(['water', 'mud', 'thumpadon_tidal']);
    const back = setWorld(next, data, 1);
    expect(back).toMatchObject({ world: 1, worldsSeen: 2 });
    expect(setWorld({ ...defaultSave(), fightLevel: 14 }, data, 2).board).toBeNull();
  });

  it('the board is as big as the fight level says after a change', () => {
    const save = { ...defaultSave(), fightLevel: 14, board: createBoard(4, 3) };
    expect(setWorld(save, data, 2).board).toMatchObject({ cols: 5, rows: 5 });
  });

  it('grown-up tools work in world 2', () => {
    const save = setWorld(defaultSave(), data, 2);
    const full = unlockBook(save, snow);
    expect(full.found).toContain('ice:10');
    expect(full.found).toContain('yeti:7');
    expect(full.best.ice).toBe(10);
    expect(bookKeys(snow)).not.toContain('fire:1');
    for (const make of [placeSecretPair, placeMegaTest]) {
      const s = make(save, snow);
      expect(s.board!.cells[0]).not.toBeNull();
      expect(s.board!.cells.some((c) => c?.kind.startsWith('thumpadon') && !snow.secret.forms.some((f) => f.id === c.kind))).toBe(false);
    }
    const pair = placeSecretPair(save, snow);
    expect(dragMerge(pair.board!, 0, 1, rules, pair.found.includes('thumpadon_frost:10')).events[0]?.type).toBe('secret');
  });
});

describe('world checks catch mistakes', () => {
  const broken = (change: (d: GameData) => void): string => {
    const d = structuredClone(data);
    change(d);
    return crossCheck(d).join('; ');
  };
  it('a wheel that does not go round', () => {
    expect(broken((d) => (d.worlds[1]!.beats = {}))).toContain('world snow');
  });
  it('an unknown element, a repeated world id, a missing mix or creature', () => {
    expect(broken((d) => (d.worlds[1]!.elements[0] = 'plasma'))).toContain('plasma');
    expect(broken((d) => (d.worlds[1]!.id = 'meadow'))).toContain('duplicate world');
    expect(broken((d) => (d.full.mixes.mixes = d.full.mixes.mixes.filter((m) => m.result !== 'yeti')))).toContain('no mix for');
    expect(broken((d) => (d.full.creatures.creatures = d.full.creatures.creatures.filter((c) => c.id !== 'ice_7')))).toContain('ice level 7');
  });
  it('typos in the full data that no world would show', () => {
    expect(broken((d) => (d.full.mixes.mixes[0]!.a = 'plasma'))).toContain('plasma');
    expect(broken((d) => (d.full.secret.forms[1]!.a = 'plasma'))).toContain('unknown parent plasma');
  });
  it('an unlock giant that cannot be made in its world', () => {
    expect(broken((d) => (d.worlds[1]!.unlockGiant = 'thumpadon'))).toContain('unlock giant');
  });
});
