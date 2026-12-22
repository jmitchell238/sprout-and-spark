import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import {
  IDLE_MS,
  activeMs,
  createPlayLog,
  dayKeys,
  duration,
  milestoneIds,
  milestoneLabel,
  parsePlayData,
  playerName,
  screenReport,
  shareLines,
  type PlayStore,
} from '../src/save/playLog';
import { defaultSave, type SaveData } from '../src/save/types';

const data = loadGameData();

function memory(start?: unknown): PlayStore & { value: unknown; writes: number } {
  return {
    value: start,
    writes: 0,
    async get() { return this.value; },
    async set(v) { this.writes++; this.value = JSON.parse(JSON.stringify(v)); },
  };
}

function world(store: PlayStore | null = memory()) {
  let t = new Date(2026, 11, 22, 10, 0, 0).getTime();
  const log = createPlayLog({ store, now: () => t, data });
  return {
    log,
    pass(seconds: number) { for (let i = 0; i < seconds; i += 5) { t += Math.min(5, seconds - i) * 1000; log.tick(); } },
    jump(ms: number) { t += ms; },
  };
}

const save = (more: Partial<SaveData> = {}): SaveData => ({ ...defaultSave(), ...more });
const rec = (l: ReturnType<typeof world>['log'], id = 'p1') => l.data().players[id]!;

async function playing(w: ReturnType<typeof world>, s = save()) {
  await w.log.load();
  w.log.saveLoaded('p1', s);
  w.log.setPlayer('p1');
  w.log.setCounting(true);
  w.log.touch();
}

describe('what counts as active', () => {
  it('is only the time within 60 s of a touch', () => {
    expect(IDLE_MS).toBe(60_000);
    expect(activeMs(0, 5000, 0)).toBe(5000);
    expect(activeMs(55_000, 65_000, 0)).toBe(5000);
    expect(activeMs(70_000, 80_000, 0)).toBe(0);
    expect(activeMs(0, 5000, null)).toBe(0);
    expect(activeMs(9000, 1000, 0)).toBe(0);
  });
  it('stops counting when idle and starts again on a touch', async () => {
    const w = world();
    await playing(w);
    w.pass(200);
    expect(rec(w.log).total).toBe(60_000);
    w.log.touch();
    w.pass(10);
    expect(rec(w.log).total).toBe(70_000);
    expect(rec(w.log).days['2026-12-22']).toBe(70_000);
  });
  it('does not count while hidden, outside the game scenes, or with no player', async () => {
    const w = world();
    await w.log.load();
    w.log.setCounting(true);
    w.log.touch();
    w.pass(10);
    expect(w.log.data().players).toEqual({});
    w.log.setPlayer('p1');
    w.log.setVisible(false);
    w.pass(10);
    w.log.setVisible(true);
    w.pass(5);
    w.log.setCounting(false);
    w.pass(10);
    expect(rec(w.log).total).toBe(5000);
  });
  it('keeps two players apart', async () => {
    const w = world();
    await playing(w);
    w.pass(10);
    w.log.saveLoaded('p2', save());
    w.log.setPlayer('p2');
    w.log.touch();
    w.pass(20);
    expect([rec(w.log).total, rec(w.log, 'p2').total]).toEqual([10_000, 20_000]);
    expect(playerName('p2')).toBe('player 2');
  });
});

describe('milestones', () => {
  it('lists what a save shows', () => {
    const ids = milestoneIds(save({ found: ['fire:3', 'thumpadon:10'], fightLevel: 14, champions: ['fire'], mega: { thumpadon: 2 } }), data);
    expect(ids).toEqual(['found:fire:3', 'giant:thumpadon', 'fight:5', 'fight:10', 'grid:4x4', 'grid:5x4', 'grid:5x5', 'champion:fire', 'mega:thumpadon:1', 'mega:thumpadon:2']);
    expect(milestoneIds(save(), data)).toEqual([]);
  });
  it('labels them in plain words', () => {
    expect(milestoneLabel('giant:thumpadon', data)).toBe('Thumpadon');
    expect(milestoneLabel('found:fire:3', data)).toBe('Found Ember (fire:3)');
    expect(milestoneLabel('mega:thumpadon:2', data)).toBe('Thumpadon Mega 2');
    expect(milestoneLabel('grid:4x4', data)).toBe('Board grew to 4 x 4');
    expect(milestoneLabel('champion:fire', data)).toContain('champion');
    expect(milestoneLabel('fight:10', data)).toBe('Fight level 10');
  });
  it('records the first time only, with the seconds played so far', async () => {
    const w = world();
    await playing(w);
    w.pass(30);
    w.log.saveWritten('p1', save({ fightLevel: 5 }));
    w.pass(10);
    w.log.saveWritten('p1', save({ fightLevel: 6 }));
    w.log.saveWritten('p1', save()); // a reset save
    w.log.saveWritten('p1', save({ fightLevel: 5 }));
    expect(rec(w.log).milestones).toEqual({ 'fight:5': { at: 30, date: '2026-12-22' }, 'grid:4x4': { at: 30, date: '2026-12-22' } });
  });
  it('marks what an old save already has as before the log', async () => {
    const w = world();
    const old = save({ fightLevel: 20, champions: ['water'], found: ['water:10'] });
    await playing(w, old);
    w.log.saveWritten('p1', old);
    const m = rec(w.log).milestones;
    expect(m['champion:water']).toEqual({ at: null, date: '2026-12-22', how: 'before' });
    expect(Object.values(m).every((x) => x.at === null)).toBe(true);
    w.log.saveLoaded('p1', save({ ...old, fightLevel: 25 }));
    expect(rec(w.log).milestones['fight:25']).toBeUndefined();
  });
  it('does not time what the grown-up tools put in the save', async () => {
    const w = world();
    await playing(w);
    w.log.toolChange('p1', save({ fightLevel: 10 }));
    w.log.saveWritten('p1', save({ fightLevel: 10 }));
    expect(rec(w.log).milestones['fight:10']).toEqual({ at: null, date: '2026-12-22', how: 'tool' });
  });
});

describe('keeping it', () => {
  it('survives a restart', async () => {
    const store = memory();
    const a = world(store);
    await playing(a);
    a.pass(20);
    a.log.saveWritten('p1', save({ fightLevel: 5 }));
    await a.log.flush();
    const b = world(store);
    await b.log.load();
    expect(rec(b.log).total).toBe(20_000);
    expect(rec(b.log).milestones['fight:5']!.at).toBe(20);
  });
  it('does not write over stored data before it has been read, and keeps what happened meanwhile', async () => {
    const store = memory({ version: 1, players: { p1: { total: 100_000, days: {}, milestones: {}, seeded: true } } });
    const w = world(store);
    w.log.setPlayer('p1');
    w.log.setCounting(true);
    w.log.touch();
    w.pass(10);
    expect(store.writes).toBe(0);
    await w.log.load();
    expect(rec(w.log).total).toBe(110_000);
  });
  it('clear forgets everything and then marks current progress as before the log', async () => {
    const store = memory();
    const w = world(store);
    await playing(w);
    w.pass(20);
    w.log.saveWritten('p1', save({ fightLevel: 5 }));
    await w.log.clear();
    expect(rec(w.log).total).toBe(0);
    expect(rec(w.log).milestones['fight:5']!.how).toBe('before');
    expect((store.value as { players: Record<string, { total: number }> }).players.p1!.total).toBe(0);
  });
  it('works with no storage or a broken one, and never writes after a failed read', async () => {
    for (const store of [null, { get: () => Promise.reject(new Error('x')), set: () => Promise.reject(new Error('x')) }]) {
      const w = world(store);
      await playing(w);
      w.pass(10);
      await expect(w.log.flush()).resolves.toBeUndefined();
      expect(rec(w.log).total).toBe(10_000);
    }
  });
  it('reads broken stored data as empty', () => {
    expect(parsePlayData('nonsense').players).toEqual({});
    expect(parsePlayData({ players: { p1: { total: 'x', days: { a: 1 }, milestones: { q: 3 } }, bob: {} } }).players).toEqual({ p1: { total: 0, days: {}, milestones: {}, seeded: false } });
  });
});

describe('reports', () => {
  it('formats times and the last seven days', () => {
    expect(duration(4320)).toBe('1 h 12 min');
    expect(duration(59)).toBe('0 min');
    expect(dayKeys(new Date(2026, 0, 2).getTime(), 7)).toEqual(['2026-01-02', '2026-01-01', '2025-12-31', '2025-12-30', '2025-12-29', '2025-12-28', '2025-12-27']);
  });
  it('gives the screen a summary and the share file every line, with no names', async () => {
    const w = world();
    await playing(w);
    w.pass(40);
    w.log.touch();
    w.pass(40);
    w.log.saveWritten('p1', save({ champions: ['fire'], found: ['fire:1'] }));
    const r = screenReport(w.log.data(), ['p1', 'p2'], new Date(2026, 11, 22).getTime(), data);
    expect(r[0]).toMatchObject({ title: 'Player 1', total: '1 min', today: '1 min', found: 1 });
    expect(r[0]!.days).toHaveLength(7);
    expect(r[0]!.milestones[0]).toMatch(/champion.*: after 1 min/);
    expect(r[1]).toMatchObject({ title: 'Player 2', total: '0 min', milestones: [] });
    expect(shareLines(w.log.data(), data)).toEqual([
      'player 1 total 80 s',
      'player 1 day 2026-12-22 80 s',
      expect.stringMatching(/^player 1 milestone found:fire:1 at 80 s on 2026-12-22 \(Found Spark/),
      expect.stringMatching(/^player 1 milestone champion:fire at 80 s on 2026-12-22 /),
    ]);
  });
});
