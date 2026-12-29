import { describe, expect, it, test } from 'vitest';
import { buildBackup, parseBackup } from '../src/save/backup';
import { BLOB_PREFIX, encodeBlob } from '../src/save/codec';
import { SAVE_PREFIX, storageKey } from '../src/save/keys';
import { saveKeyFor } from '../src/save/profiles';
import { SAVE_DEBOUNCE_MS, createSaveStore, type BlobStore, type Later } from '../src/save/saveStore';
import { defaultSave, migrateSave, readBoard, type SaveData } from '../src/save/types';

function memory(): BlobStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(key) {
      return data.get(key);
    },
    async set(key, value) {
      data.set(key, value);
    },
  };
}

function manualLater(): { later: Later; run(): void; count(): number } {
  const jobs: (() => void)[] = [];
  return {
    later: (job) => void jobs.push(job),
    run: () => jobs.splice(0).forEach((j) => j()),
    count: () => jobs.length,
  };
}

function sample(): SaveData {
  return {
    version: 1,
    best: { fire: 4, water: 2 },
    found: ['fire:1', 'fire:4', 'steam:3'],
    fightLevel: 7,
    stars: 12,
    coins: 340,
    luckyEggs: 2,
    lastGift: '2026-12-22',
    champions: ['fire', 'steam'],
    mega: {},
    world: 1,
    worldsSeen: 1,
    requests: [null, null, null],
    requestsDone: 0,
    friendMerges: 0,
    losses: 0,
    hatches: 0,
    buddies: [], places: {},
    board: { cols: 2, rows: 2, cells: [{ kind: 'fire', level: 3 }, null, { kind: 'water', level: 2, lucky: true }, { kind: 'fire', level: 10, champion: true }] },
  };
}

describe('migrate and default', () => {
  test('default save: fight level 1, no stars, no board', () => {
    expect(defaultSave()).toEqual({ version: 1, best: {}, found: [], fightLevel: 1, stars: 0, coins: 0, luckyEggs: 0, lastGift: '', champions: [], mega: {}, world: 1, worldsSeen: 1, board: null, requests: [null, null, null], requestsDone: 0, friendMerges: 0, losses: 0, hatches: 0, buddies: [], places: {} });
  });
  test('an old save without coins loads with 0 coins; a stored amount is kept; a broken one is 0', () => {
    expect(migrateSave({ stars: 3, fightLevel: 4 })!.coins).toBe(0);
    expect(migrateSave({ coins: 250 })!.coins).toBe(250);
    expect(migrateSave({ coins: -5 })!.coins).toBe(0);
    expect(migrateSave({ coins: 'many' })!.coins).toBe(0);
  });
  test('an empty or partial object is filled with defaults', () => {
    expect(migrateSave({})).toEqual(defaultSave());
    expect(migrateSave({ stars: 5, best: { fire: 3 } })).toEqual({ ...defaultSave(), stars: 5, best: { fire: 3 } });
  });
  test('a full save is kept as it is', () => {
    expect(migrateSave(sample())).toEqual(sample());
  });
  test('a champion piece survives a round trip, and old pieces without the flag load', () => {
    const back = migrateSave(JSON.parse(JSON.stringify(sample())))!;
    expect(back.board!.cells[3]).toEqual({ kind: 'fire', level: 10, champion: true });
    expect(back.board!.cells[0]).toEqual({ kind: 'fire', level: 3 });
    expect(back.board!.cells[0]).not.toHaveProperty('champion');
  });
  test('broken fields fall back one by one', () => {
    const save = migrateSave({ best: { fire: 'x', air: 2 }, found: ['fire:1', 'fire:1', 5, 'bad'], fightLevel: -3, stars: 1.5, board: { cols: 2, rows: 2, cells: [] } });
    expect(save).toEqual({ ...defaultSave(), best: { air: 2 }, found: ['fire:1'] });
  });
  test('luckyEggs is filled in, kept, and repaired', () => {
    expect(migrateSave({ stars: 1 })!.luckyEggs).toBe(0);
    expect(migrateSave({ luckyEggs: 3 })!.luckyEggs).toBe(3);
    expect(migrateSave({ luckyEggs: -1 })!.luckyEggs).toBe(0);
    expect(migrateSave({ luckyEggs: 'x' })!.luckyEggs).toBe(0);
  });
  test('champions is filled in, kept, and repaired', () => {
    expect(migrateSave({ stars: 1 })!.champions).toEqual([]);
    expect(migrateSave({ champions: ['fire', 'steam'] })!.champions).toEqual(['fire', 'steam']);
    expect(migrateSave({ champions: ['fire', 'fire', 5, 'Bad Kind', null] })!.champions).toEqual(['fire']);
    expect(migrateSave({ champions: 'fire' })!.champions).toEqual([]);
  });
  test('not an object is refused', () => {
    expect(migrateSave(null)).toBeNull();
    expect(migrateSave('x')).toBeNull();
    expect(migrateSave([])).toBeNull();
  });
  test('one unreadable cell becomes empty and the rest of the board is kept', () => {
    const board = readBoard({
      cols: 3,
      rows: 2,
      cells: [{ kind: 'fire', level: 3 }, { kind: 'water', level: 100 }, { kind: 5, level: 1 }, 'future', { kind: 'air', level: 2, lucky: true }, { kind: 'earth', level: 4, champion: true }],
    });
    expect(board).toEqual({
      cols: 3,
      rows: 2,
      cells: [{ kind: 'fire', level: 3 }, null, null, null, { kind: 'air', level: 2, lucky: true }, { kind: 'earth', level: 4, champion: true }],
    });
    expect(readBoard({ cols: 0, rows: 2, cells: [] })).toBeNull();
    expect(readBoard({ cols: 2, rows: 2, cells: [null, null, null] })).toBeNull();
    expect(readBoard({ cols: 2, rows: 2, cells: 'x' })).toBeNull();
  });
  test('board reading checks size and cells', () => {
    expect(readBoard(sample().board)).toEqual(sample().board);
    expect(readBoard({ cols: 2, rows: 1, cells: [null, { kind: 'fire', level: 0 }] })).toEqual({ cols: 2, rows: 1, cells: [null, null] });
    expect(readBoard({ cols: 2, rows: 1, cells: [null] })).toBeNull();
  });
});

describe('save store', () => {
  async function setup() {
    const mem = memory();
    const timer = manualLater();
    const store = createSaveStore(mem, memory(), timer.later);
    await store.loadProfiles();
    const player = (await store.addPlayer('earth'))!;
    return { mem, timer, store, player };
  }

  it('a new player starts fresh, and a save comes back after a restart', async () => {
    const { mem, store, player } = await setup();
    expect(await store.select(player.id)).toEqual(defaultSave());
    store.save(sample());
    await store.flush();
    const again = createSaveStore(mem, memory(), () => undefined);
    const profiles = await again.loadProfiles();
    expect(profiles.players.map((p) => p.id)).toEqual([player.id]);
    expect(profiles.current).toBe(player.id);
    expect(await again.select(player.id)).toEqual(sample());
  });

  it('writes wait for the debounce, a burst is one write, and flush writes at once', async () => {
    const { mem, timer, store, player } = await setup();
    await store.select(player.id);
    const key = saveKeyFor(player.id);
    store.save({ ...sample(), stars: 1 });
    store.save({ ...sample(), stars: 2 });
    store.save({ ...sample(), stars: 3 });
    expect(timer.count()).toBe(1);
    expect(SAVE_DEBOUNCE_MS).toBeLessThan(1000);
    expect(mem.data.has(key)).toBe(false);
    timer.run();
    await store.idle();
    expect(migrateSave(await readOf(mem, key))!.stars).toBe(3);
    store.save({ ...sample(), stars: 9 });
    await store.flush();
    expect(migrateSave(await readOf(mem, key))!.stars).toBe(9);
  });

  it('saving with nobody picked does nothing', async () => {
    const { mem, store } = await setup();
    store.save(sample());
    await store.flush();
    expect([...mem.data.keys()].some((k) => k.includes('save.p'))).toBe(false);
  });

  it('keeps the previous valid save as last-good and falls back to it', async () => {
    const { mem, store, player } = await setup();
    await store.select(player.id);
    store.save({ ...sample(), stars: 1 });
    await store.flush();
    store.save({ ...sample(), stars: 2 });
    await store.flush();
    const key = saveKeyFor(player.id);
    expect(migrateSave(await readOf(mem, key + '.lastgood'))!.stars).toBe(1);
    mem.data.set(key, 'SS1:garbage.00000000');
    const again = createSaveStore(mem, memory(), () => undefined);
    await again.loadProfiles();
    expect((await again.select(player.id))!.stars).toBe(1);
    expect(mem.data.get(key + '.corrupt')).toBe('SS1:garbage.00000000');
  });

  it('a corrupt main save does not replace a good last-good copy', async () => {
    const { mem, store, player } = await setup();
    await store.select(player.id);
    store.save({ ...sample(), stars: 1 });
    await store.flush();
    store.save({ ...sample(), stars: 2 });
    await store.flush();
    const key = saveKeyFor(player.id);
    mem.data.set(key, 'broken');
    store.save({ ...sample(), stars: 3 });
    await store.flush();
    expect(migrateSave(await readOf(mem, key + '.lastgood'))!.stars).toBe(1);
  });

  it('starts fresh when both copies are bad, and never throws', async () => {
    const { mem, store, player } = await setup();
    const key = saveKeyFor(player.id);
    mem.data.set(key, 'junk');
    mem.data.set(key + '.lastgood', 'junk too');
    expect(await store.select(player.id)).toEqual(defaultSave());
    const broken: BlobStore = {
      async get() {
        throw new Error('no storage');
      },
      async set() {
        throw new Error('no storage');
      },
    };
    const dead = createSaveStore(broken, broken, () => undefined);
    expect((await dead.loadProfiles()).players).toEqual([]);
    expect(await dead.addPlayer('fire')).not.toBeNull();
    await expect(dead.flush()).resolves.toBeUndefined();
  });

  it('a save in the other store is adopted when IndexedDB has nothing', async () => {
    const primary = memory();
    const fallback = memory();
    fallback.data.set(storageKey('profiles'), encodeBlob({ players: [{ id: 'p1', face: 'fire', color: '#e53935' }], current: 'p1' }));
    const store = createSaveStore(primary, fallback, () => undefined);
    expect((await store.loadProfiles()).players).toHaveLength(1);
  });

  it('allows at most 4 players and keeps each save separate', async () => {
    const mem = memory();
    const store = createSaveStore(mem, memory(), () => undefined);
    await store.loadProfiles();
    for (const face of ['fire', 'water', 'earth', 'air'] as const) expect(await store.addPlayer(face)).not.toBeNull();
    expect(await store.addPlayer('fire')).toBeNull();
    await store.select('p1');
    store.save({ ...sample(), stars: 1 });
    await store.select('p2');
    store.save({ ...sample(), stars: 2 });
    await store.select('p1');
    expect((await store.select('p1'))!.stars).toBe(1);
    expect((await store.select('p2'))!.stars).toBe(2);
    expect(await store.select('p9')).toBeNull();
  });

  it('every key written starts with the prefix', async () => {
    const mem = memory();
    const store = createSaveStore(mem, memory(), () => undefined);
    await store.loadProfiles();
    await store.addPlayer('fire');
    await store.select('p1');
    store.save(sample());
    await store.flush();
    store.save({ ...sample(), stars: 2 });
    await store.flush();
    mem.data.set(saveKeyFor('p1'), 'bad');
    await createSaveStore(mem, memory(), () => undefined).select('p1');
    expect(mem.data.size).toBeGreaterThanOrEqual(4);
    for (const key of mem.data.keys()) expect(key.startsWith(SAVE_PREFIX)).toBe(true);
  });
});

async function readOf(mem: BlobStore, key: string): Promise<unknown> {
  const { decodeBlob } = await import('../src/save/codec');
  const decoded = decodeBlob(await mem.get(key));
  return decoded.ok ? decoded.value : undefined;
}

describe('backup', () => {
  const player = { id: 'p2', face: 'air' as const, color: '#fbc02d' };
  it('round-trips a player and a save as text', () => {
    const text = buildBackup(player, sample(), '2026-12-19');
    expect(text.startsWith(BLOB_PREFIX)).toBe(true);
    expect(parseBackup(`  ${text}\n`)).toEqual({ ok: true, backup: { player, save: sample() }, createdAt: '2026-12-19' });
  });
  it('refuses tampered, foreign and empty text', () => {
    const text = buildBackup(player, sample(), 'd');
    expect(parseBackup(text.slice(0, -1) + (text.endsWith('0') ? '1' : '0')).ok).toBe(false);
    expect(parseBackup(encodeBlob({ kind: 'other', version: 1 })).ok).toBe(false);
    expect(parseBackup(encodeBlob([1])).ok).toBe(false);
    expect(parseBackup('').ok).toBe(false);
  });
  it('restores into the right slot and adds the player if there is room', async () => {
    const mem = memory();
    const store = createSaveStore(mem, memory(), () => undefined);
    await store.loadProfiles();
    const parsed = parseBackup(buildBackup(player, sample(), 'd'));
    if (!parsed.ok) throw new Error('parse');
    expect(await store.restorePlayer(parsed.backup)).toEqual(sample());
    expect(store.profiles().players.map((p) => p.id)).toEqual(['p2']);
    expect(await store.select('p2')).toEqual(sample());
    const text = await store.exportPlayer('p2', 'd');
    expect(parseBackup(text!)).toMatchObject({ ok: true });
    expect(await store.exportPlayer('p4', 'd')).toBeNull();
  });
});

describe('save hooks', () => {
  it('tell of loads, writes and failures, off the tap path', async () => {
    const seen: string[] = [];
    const store_ = memory();
    const later = manualLater();
    const store = createSaveStore(store_, memory(), later.later, {
      selected: (id) => seen.push(`selected ${id}`),
      written: (id, data) => seen.push(`written ${id} ${data.coins}`),
      failed: () => seen.push('failed'),
    });
    await store.addPlayer('fire');
    await store.select('p1');
    store.save({ ...defaultSave(), coins: 5 });
    expect(seen).toEqual(['selected p1']);
    later.run();
    await store.idle();
    expect(seen).toEqual(['selected p1', 'written p1 5']);
    store_.set = async () => {
      throw new Error('full');
    };
    store.save(defaultSave());
    later.run();
    await store.idle();
    expect(seen.at(-1)).toBe('failed');
  });
  it('a hook that throws does not stop saving', async () => {
    const store = createSaveStore(memory(), memory(), (run) => run(), {
      written: () => {
        throw new Error('x');
      },
    });
    await store.addPlayer('fire');
    await store.select('p1');
    store.save({ ...defaultSave(), coins: 9 });
    await store.idle();
    expect((await store.select('p1'))!.coins).toBe(9);
  });
});
