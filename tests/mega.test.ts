import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { SecretFileSchema } from '../src/data/schema';
import { buildBackup, parseBackup } from '../src/save/backup';
import { decodeBlob, encodeBlob } from '../src/save/codec';
import { placeMegaTest } from '../src/save/debug';
import { createSaveStore, type BlobStore } from '../src/save/saveStore';
import { MAX_MEGA, defaultSave, migrateSave, type SaveData } from '../src/save/types';
import {
  canTap,
  championKinds,
  creaturesMade,
  dragMerge,
  findMatch,
  findMix,
  gridForFightLevel,
  isStuck,
  megaFeed,
  megaOf,
  megaReached,
  moveTo,
  rescueBoard,
  resizeBoard,
  sell,
  sellPrice,
  tapMerge,
  updateBest,
  type Board,
  type BoardEvent,
  type Cell,
  type Piece,
} from '../src/sim/board';
import { TICK_SECONDS, pieceFightPower, simulateFight, teamStrength, type FightEvent } from '../src/sim/fight';
import { rulesFromData, type FightRules } from '../src/sim/rules';

const data = loadGameData();
const rules = rulesFromData(data);

const champ = (kind: string): Piece => ({ kind, level: 10, champion: true });
const giant = (kind: string, mega?: number): Piece => (mega === undefined ? { kind, level: 10 } : { kind, level: 10, mega });
const row = (...cells: Cell[]): Board => ({ cols: cells.length, rows: 1, cells });
const FORMS = data.secret.forms.map((f) => f.id);
const PRISM = data.secret.finale.id;
const GIANTS = [...FORMS, PRISM];
const CHAMPION_KINDS = [...data.elements.elements.map((e) => e.id), ...data.creatures.hybrids.map((h) => h.id)];
const BOTH_WAYS = [[0, 1], [1, 0]] as const;

function expectNothing(a: Cell, b: Cell): void {
  const board = row(a, b);
  for (const unlocked of [false, true]) {
    for (const [from, to] of BOTH_WAYS) {
      const r = dragMerge(board, from, to, rules, unlocked);
      expect(r.events).toEqual([]);
      expect(r.board).toBe(board);
    }
  }
}

describe('mega data', () => {
  it('holds max 8 and 0.25 a level, reaches the rules, and matches the save clamp', () => {
    expect(data.secret.mega).toEqual({ max: 8, powerPerLevel: 0.25 });
    expect(rules.secret!.mega).toEqual(data.secret.mega);
    expect(MAX_MEGA).toBe(data.secret.mega.max);
  });
  it('the schema rejects bad numbers', () => {
    const ok = (mega: unknown): boolean => SecretFileSchema.safeParse({ ...data.secret, mega }).success;
    expect(ok({ max: 8, powerPerLevel: 0.25 })).toBe(true);
    for (const max of [0, -1, 21, 2.5, '8', null]) expect(ok({ max, powerPerLevel: 0.25 }), `max ${max}`).toBe(false);
    for (const powerPerLevel of [0, -0.25, Infinity, NaN, '1', null]) expect(ok({ max: 8, powerPerLevel }), `power ${powerPerLevel}`).toBe(false);
    expect(ok(undefined)).toBe(false);
  });
});

describe('a giant eats a champion', () => {
  it('megaOf reads a missing mega as 0', () => {
    expect(megaOf({})).toBe(0);
    expect(megaOf({ mega: 5 })).toBe(5);
  });
  it('both drag directions: the result lands at the target and the source empties', () => {
    for (const unlocked of [false, true]) {
      const onGiant = dragMerge(row(champ('water'), null, giant('thumpadon')), 0, 2, rules, unlocked);
      expect(onGiant.board.cells).toEqual([null, null, giant('thumpadon', 1)]);
      expect(onGiant.events).toEqual([{ type: 'mega', from: 0, to: 2, kind: 'thumpadon', level: 10, mega: 1, eaten: 'water' }]);
      const onChampion = dragMerge(row(giant('thumpadon', 3), null, champ('water')), 0, 2, rules, unlocked);
      expect(onChampion.board.cells).toEqual([null, null, giant('thumpadon', 4)]);
      expect(onChampion.events).toEqual([{ type: 'mega', from: 0, to: 2, kind: 'thumpadon', level: 10, mega: 4, eaten: 'water' }]);
    }
  });
  it('all six giants eat any champion, hybrids included', () => {
    expect(GIANTS).toHaveLength(6);
    for (const g of GIANTS) {
      for (const c of CHAMPION_KINDS) {
        for (const [a, b] of [[champ(c), giant(g)], [giant(g), champ(c)]] as const) {
          const r = dragMerge(row(a, b), 0, 1, rules);
          expect(r.board.cells).toEqual([null, giant(g, 1)]);
          expect(r.events).toMatchObject([{ type: 'mega', kind: g, eaten: c }]);
        }
      }
    }
  });
  it('megaFeed is symmetric and needs exactly one giant and one champion', () => {
    expect(megaFeed(giant('thumpadon'), champ('fire'), rules)).toEqual(giant('thumpadon', 1));
    expect(megaFeed(champ('fire'), giant('thumpadon'), rules)).toEqual(giant('thumpadon', 1));
    expect(megaFeed(champ('fire'), champ('water'), rules)).toBeNull();
    expect(megaFeed(giant('thumpadon'), giant('thumpadon'), rules)).toBeNull();
    expect(megaFeed(giant('thumpadon'), { kind: 'fire', level: 10 }, rules)).toBeNull();
    expect(megaFeed(giant('thumpadon'), champ('fire'), { ...rules, secret: undefined })).toBeNull();
  });
  it('a level 10 creature that is not a champion is not eaten', () => {
    for (const k of CHAMPION_KINDS) expectNothing({ kind: k, level: 10 }, giant('thumpadon'));
  });
  it('two of the same giant do nothing, whatever their Mega levels', () => {
    for (const g of GIANTS) expectNothing(giant(g, 2), giant(g, 5));
  });
  it('at Mega 8 a giant eats nothing more', () => {
    for (const g of GIANTS) expectNothing(champ('fire'), giant(g, 8));
    expect(dragMerge(row(champ('fire'), giant('thumpadon', 7)), 0, 1, rules).board.cells[1]).toEqual(giant('thumpadon', 8));
  });
  it('champion + champion combos still win', () => {
    const r = dragMerge(row(champ('fire'), champ('lava'), giant('thumpadon', 2)), 0, 1, rules);
    expect(r.events).toMatchObject([{ type: 'secret', kind: 'thumpadon' }]);
    expect(r.board.cells).toEqual([null, { kind: 'thumpadon', level: 10 }, giant('thumpadon', 2)]);
    expect('mega' in r.events[0]!).toBe(false);
  });
  it('the finale keeps the higher Mega of the two, in both orders', () => {
    for (const [a, b] of [[5, 2], [2, 5], [5, 0], [0, 5]] as const) {
      const r = dragMerge(row(giant('thumpadon', a || undefined), giant('thumpadon_tidal', b || undefined)), 0, 1, rules, true);
      expect(r.board.cells).toEqual([null, giant(PRISM, 5)]);
      expect(r.events).toEqual([{ type: 'secret', from: 0, to: 1, a: 'thumpadon', b: 'thumpadon_tidal', kind: PRISM, level: 10, mega: 5 }]);
    }
    const none = dragMerge(row(giant('thumpadon'), giant('thumpadon_tidal')), 0, 1, rules, true);
    expect(none.board.cells[1]).toStrictEqual({ kind: PRISM, level: 10 });
    expect('mega' in none.events[0]!).toBe(false);
  });
});

describe('a tap never feeds a giant', () => {
  it('tapMerge, canTap, findMatch and findMix leave a champion beside a giant alone', () => {
    const board = row(champ('fire'), giant('thumpadon'), champ('water'));
    for (let i = 0; i < 3; i++) {
      expect(findMatch(board, i, rules)).toBeNull();
      expect(findMix(board, i, rules)).toBeNull();
      expect(canTap(board, i, rules)).toBe(false);
      expect(tapMerge(board, i, rules)).toEqual({ board, events: [] });
    }
  });
  it('isStuck is unchanged and a rescue leaves giants and champions alone', () => {
    const board = row(champ('fire'), giant('thumpadon', 2));
    expect(isStuck(board, rules)).toBe(true);
    expect(rescueBoard(board, rules)).toEqual({ board, events: [] });
  });
});

describe('mega and the rest of the board', () => {
  const fed: BoardEvent = { type: 'mega', from: 0, to: 1, kind: 'thumpadon', level: 10, mega: 3, eaten: 'fire' };

  it('a move and a resize keep mega', () => {
    const board = row(giant('thumpadon', 4), null);
    expect(moveTo(board, 0, 1).board.cells).toEqual([null, giant('thumpadon', 4)]);
    expect(resizeBoard(board, 3, 2).cells[0]).toEqual(giant('thumpadon', 4));
  });
  it('a mega event makes no creature, champion or best level', () => {
    expect(creaturesMade([fed])).toEqual([]);
    expect(championKinds([fed])).toEqual([]);
    expect(updateBest({ fire: 3 }, [fed], rules)).toEqual({ fire: 3 });
  });
  it('megaReached takes the highest per giant from mega and secret events', () => {
    const events: BoardEvent[] = [
      fed,
      { ...fed, mega: 2 },
      { type: 'secret', from: 0, to: 1, a: 'thumpadon', b: 'thumpadon_mist', kind: PRISM, level: 10, mega: 6 },
      { type: 'secret', from: 0, to: 1, a: 'fire', b: 'lava', kind: 'thumpadon_grove', level: 10 },
      { type: 'move', from: 0, to: 1 },
    ];
    expect(megaReached(events)).toEqual({ thumpadon: 3, [PRISM]: 6 });
    expect(megaReached([])).toEqual({});
  });
  it("a giant sells for its flat price plus one champion's price per Mega level", () => {
    expect(sellPrice(giant('thumpadon'), rules)).toBe(1500);
    for (const g of FORMS) expect(sellPrice(giant(g, 8), rules)).toBe(1500 + 8 * data.coins.sell.champion);
    expect(sellPrice(giant(PRISM, 3), rules)).toBe(4000 + 3 * data.coins.sell.champion);
    expect(sell(row(giant('thumpadon', 2)), 0, rules).events).toMatchObject([{ type: 'sell', coins: 1500 + 2 * data.coins.sell.champion }]);
  });
});

describe('mega in a fight', () => {
  type Hit = Extract<FightEvent, { type: 'hit' }>;
  const against: FightRules = {
    ...rules,
    fight: { ...rules.fight, levels: [{ level: 1, boss: false, powerMultiplier: 1, enemies: [10, 10].map((level) => ({ element: 'water', level })) }] },
  };
  const noRng = (): number => {
    throw new Error('rng used');
  };
  const hits = (p: Piece): Hit[] => simulateFight(row(p), 1, noRng, against).events.filter((e): e is Hit => e.type === 'hit' && e.side === 'player' && e.tick === 1);

  it('power runs from 1x to 3x for every giant', () => {
    for (const g of GIANTS) {
      const base = g === PRISM ? 10000 : 4000;
      for (let m = 0; m <= 8; m++) expect(pieceFightPower(giant(g, m), rules)).toBe(base * (1 + 0.25 * m));
      expect(pieceFightPower(giant(g, 8), rules)).toBe(3 * base);
      expect(pieceFightPower(giant(g, 99), rules)).toBe(3 * base);
    }
    expect(teamStrength(row(giant('thumpadon', 8), giant(PRISM, 4)), rules)).toBe(12000 + 20000);
  });
  it('mega means nothing on a creature that is not a giant', () => {
    expect(pieceFightPower({ ...champ('fire'), mega: 8 }, rules)).toBe(pieceFightPower(champ('fire'), rules));
  });
  it('the fight events scale with mega', () => {
    for (const h of hits(giant('thumpadon'))) expect(h.damage).toBeCloseTo((4000 * TICK_SECONDS) / 2);
    const mega = hits(giant('thumpadon', 8));
    expect(mega).toHaveLength(2);
    for (const h of mega) expect(h.damage).toBeCloseTo((12000 * TICK_SECONDS) / 2);
  });
});

describe('mega in the save', () => {
  const cellsOf = (...cells: unknown[]): unknown => ({ board: { cols: cells.length, rows: 1, cells } });
  const readMega = (mega: unknown): Cell => migrateSave(cellsOf({ kind: 'thumpadon', level: 10, mega }))!.board!.cells[0]!;

  it('keeps good values, floors and clamps, and drops bad ones while keeping the piece', () => {
    expect(readMega(1)).toStrictEqual(giant('thumpadon', 1));
    expect(readMega(8)).toStrictEqual(giant('thumpadon', 8));
    expect(readMega(3.7)).toStrictEqual(giant('thumpadon', 3));
    expect(readMega(999)).toStrictEqual(giant('thumpadon', 8));
    for (const bad of [NaN, -1, 0, 0.5, '5', null, Infinity, -Infinity, true, {}]) expect(readMega(bad), String(bad)).toStrictEqual(giant('thumpadon'));
  });
  it('the best Mega per giant defaults to empty and old saves load', () => {
    expect(defaultSave().mega).toEqual({});
    expect(migrateSave({ stars: 2 })!.mega).toEqual({});
    for (const mega of [null, 5, 'x', [3]]) expect(migrateSave({ mega })!.mega).toEqual({});
  });
  it('reads the best Mega with the same clamping and refuses bad keys', () => {
    const raw = JSON.parse(
      '{"mega":{"thumpadon":3.7,"thumpadon_tidal":999,"thumpadon_storm":0,"thumpadon_grove":-1,"thumpadon_mist":"5","thumpadon_prism":null,"Bad Key":2,"__proto__":4,"constructor":4,"prototype":4}}',
    ) as unknown;
    const mega = migrateSave(raw)!.mega;
    expect(mega).toStrictEqual({ thumpadon: 3, thumpadon_tidal: 8 });
    expect(Object.getPrototypeOf(mega)).toBe(Object.prototype);
  });
  it('survives encode, backup and the save store', async () => {
    const save: SaveData = { ...defaultSave(), mega: { thumpadon: 8, [PRISM]: 2 }, board: row(giant('thumpadon', 8), giant(PRISM, 2), champ('fire'), null) };
    const decoded = decodeBlob(encodeBlob(save));
    expect(decoded.ok && migrateSave(decoded.value)).toStrictEqual(save);
    const parsed = parseBackup(buildBackup({ id: 'p1', face: 'fire', color: '#e53935' }, save, '2026-12-21'));
    expect(parsed.ok && parsed.backup.save).toStrictEqual(save);

    const memory = (): BlobStore => {
      const map = new Map<string, unknown>();
      return { get: async (k) => map.get(k), set: async (k, v) => void map.set(k, v) };
    };
    const store = createSaveStore(memory(), memory(), () => undefined);
    await store.loadProfiles();
    const player = (await store.addPlayer('fire'))!;
    await store.select(player.id);
    store.save(save);
    await store.flush();
    expect(await store.select(player.id)).toStrictEqual(save);
    const text = (await store.exportPlayer(player.id, '2026-12-21'))!;
    const back = parseBackup(text);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const other = createSaveStore(memory(), memory(), () => undefined);
    await other.loadProfiles();
    expect(await other.restorePlayer(back.backup)).toStrictEqual(save);
    expect(await other.select(player.id)).toStrictEqual(save);
  });
});

describe('the Mega test button', () => {
  const form = data.secret.forms.find((f) => f.id === data.secret.unlock)!;
  const max = data.elements.maxLevel;
  const placed = [
    { kind: form.id, level: data.secret.level },
    { kind: form.a, level: max, champion: true },
    { kind: form.b, level: max, champion: true },
    { kind: 'water', level: max, champion: true },
  ];

  it('makes a board when there is none, with the giant and three champions', () => {
    const s = placeMegaTest(defaultSave(), data);
    const grid = gridForFightLevel(data.board.start, data.board.growth, 1);
    expect([s.board!.cols, s.board!.rows]).toEqual([grid.cols, grid.rows]);
    expect(s.board!.cells.slice(0, 4)).toEqual(placed);
    expect(s.board!.cells.slice(4).every((c) => c === null)).toBe(true);
    expect(s.found).toEqual([`thumpadon:10`]);
    expect(migrateSave(s)).toEqual(s);
    for (const i of [1, 2, 3]) expect(dragMerge(s.board!, i, 0, rules).events).toMatchObject([{ type: 'mega', mega: 1 }]);
  });
  it('keeps the other cells and everything else, and does not repeat the found key', () => {
    const before: SaveData = {
      ...defaultSave(),
      coins: 7,
      found: ['thumpadon:10'],
      board: { cols: 3, rows: 2, cells: Array.from({ length: 6 }, () => ({ kind: 'air', level: 2 })) },
    };
    const s = placeMegaTest(before, data);
    expect(s.board!.cells.slice(4)).toEqual(before.board!.cells.slice(4));
    expect(s.coins).toBe(7);
    expect(s.found).toEqual(['thumpadon:10']);
    expect(before.board!.cells[0]).toEqual({ kind: 'air', level: 2 });
  });
});
