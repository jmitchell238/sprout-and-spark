import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { MIX_STAGE_RANGES } from '../src/render/book';
import { createBoard, eggLevel, type Board, type BoardEvent } from '../src/sim/board';
import { enemyTeamFor, giantsUnlocked } from '../src/sim/fight';
import {
  STAGE_RANGES,
  advanceRequests,
  countMerges,
  isDone,
  isPossible,
  makeRequest,
  nextBossLevel,
  requestReward,
  wishKey,
  type Request,
  type RequestSlots,
  type RequestSnapshot,
} from '../src/sim/requests';
import { mulberry32 } from '../src/sim/rng';
import { fightCoins, rulesFromData } from '../src/sim/rules';
import { collectFriend, finishRequests, friendsAwake, swapFriend, updateFriends } from '../src/save/friends';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { visitBuy, startVisit } from '../src/render/shopVisit';
import { milestoneIds, milestoneLabel } from '../src/save/playLog';

const data = loadGameData();
const rules = rulesFromData(data);
const elements = data.elements.elements.map((e) => e.id);
const hybrids = data.creatures.hybrids.map((h) => h.id);
const giants = [...data.secret.forms.map((f) => f.id), data.secret.finale.id];

function newSave(): SaveData {
  return { ...defaultSave(), board: createBoard(4, 3) };
}

function middleSave(): SaveData {
  const found: string[] = [];
  for (const e of elements) for (let l = 1; l <= 6; l++) found.push(`${e}:${l}`);
  found.push('steam:3');
  return { ...defaultSave(), board: createBoard(5, 4), best: { fire: 6, water: 6, earth: 5, air: 6 }, found, fightLevel: 12 };
}

function doneSave(): SaveData {
  const found: string[] = [];
  for (const e of elements) for (let l = 1; l <= 10; l++) found.push(`${e}:${l}`);
  for (const h of hybrids) for (let l = 2; l <= 10; l++) found.push(`${h}:${l}`);
  for (const g of giants) found.push(`${g}:10`);
  const board = createBoard(7, 7);
  board.cells[0] = { kind: 'thumpadon', level: 10, mega: 8 };
  return {
    ...defaultSave(),
    board,
    best: { fire: 10, water: 10, earth: 10, air: 10 },
    found,
    champions: [...elements, ...hybrids],
    mega: Object.fromEntries(giants.map((g) => [g, 8])),
    fightLevel: 130,
  };
}

const snap = (s: SaveData): RequestSnapshot => ({ found: s.found, best: s.best, champions: s.champions, board: s.board, fightLevel: s.fightLevel });
const req = (over: Partial<Request>): Request => ({ type: 'make', kind: 'fire', level: 2, count: 1, progress: 0, face: 'fire:1', ...over });
const slots = (a: Request | null, b: Request | null = null, c: Request | null = null): RequestSlots => [a, b, c];

/** Is this wish one a child could fulfil from here? Written apart from isPossible, as a check on it. */
function checkPossible(r: Request, s: SaveData): void {
  const unlocked = giantsUnlocked(s.found, rules);
  const egg = (e: string): number => eggLevel(e, s.best, rules, false);
  if (r.type === 'win') expect(r.count).toBeGreaterThanOrEqual(1);
  else if (r.type === 'boss') {
    expect(r.level).toBeGreaterThanOrEqual(s.fightLevel);
    expect(enemyTeamFor(r.level, rules, unlocked).boss).toBe(true);
  } else if (r.type === 'feed') {
    expect(unlocked).toBe(true);
    expect(s.board!.cells.some((c) => c?.kind === r.kind && (c.mega ?? 0) < data.secret.mega.max)).toBe(true);
  } else if (r.type === 'champion') {
    expect([...elements, ...hybrids]).toContain(r.kind);
  } else {
    expect([...elements, ...hybrids]).toContain(r.kind);
    expect(r.level).toBeGreaterThanOrEqual(1);
    expect(r.level).toBeLessThanOrEqual(10);
    if (elements.includes(r.kind)) expect(r.level).toBeGreaterThanOrEqual(egg(r.kind));
    else {
      const mix = data.mixes.mixes.find((m) => m.result === r.kind)!;
      expect(r.level - 1).toBeGreaterThanOrEqual(Math.max(egg(mix.a), egg(mix.b)));
    }
    if (r.type === 'find') {
      const range = elements.includes(r.kind) ? [r.level, r.level] : MIX_STAGE_RANGES.find(([lo, hi]) => r.level >= lo && r.level <= hi)!;
      for (let l = range[0]!; l <= range[1]!; l++) expect(s.found).not.toContain(`${r.kind}:${l}`);
    }
  }
}

describe('request data', () => {
  it('loads and keeps the mix stages of the book', () => {
    expect(rules.requests.merges).toEqual([3, 6, 9]);
    expect(STAGE_RANGES).toEqual(MIX_STAGE_RANGES);
  });
});

describe('2000 requests from three kinds of save', () => {
  for (const [name, save] of [['new', newSave()], ['middle', middleSave()], ['everything done', doneSave()]] as const) {
    it(`${name}: always possible, three different, no early secrets, sane rewards`, () => {
      const rng = mulberry32(7);
      let s: SaveData = { ...save, friendMerges: 9 };
      const seen = new Set<string>();
      let made = 0;
      for (let i = 0; made < 2000; i++) {
        s = updateFriends(s, rng, rules).save;
        const list = s.requests as Request[];
        expect(list.every((r) => r !== null)).toBe(true);
        expect(new Set(list.map(wishKey)).size).toBe(3);
        for (const r of list) {
          checkPossible(r, s);
          expect(isPossible(r, snap(s), rules)).toBe(true);
          expect(r.progress).toBe(0);
          expect(s.found.length === 0 ? ['fire:1'] : s.found).toContain(r.face);
          expect(giants).not.toContain(r.face.split(':')[0]);
          if (!giantsUnlocked(s.found, rules)) {
            expect(r.type).not.toBe('feed');
            expect(giants).not.toContain(r.kind);
          }
          seen.add(r.type);
        }
        const slot = i % 3;
        const before = wishKey(list[slot]!);
        if (i % 2 === 0) s = swapFriend(s, slot, rng, rules)!;
        else {
          s = { ...s, requests: finishRequests(s.requests) };
          const coins = s.coins;
          const done = s.requestsDone;
          const out = collectFriend(s, slot, rng, rules)!;
          s = out.save;
          const win = fightCoins('win', s.fightLevel, false, rules);
          expect(out.reward).toEqual([{ coins: win, luckyEggs: 0 }, { coins: win, luckyEggs: 1 }, { coins: 5 * win, luckyEggs: 3 }][slot]);
          expect(s.coins).toBe(coins + out.reward.coins);
          expect(s.requestsDone).toBe(done + 1);
          s = { ...s, requests: s.requests.map((r) => r && { ...r, progress: 0 }) as RequestSlots, luckyEggs: 0, coins: 0 };
        }
        expect(wishKey(s.requests[slot]!)).not.toBe(before);
        made++;
      }
      if (name === 'everything done') {
        expect([...seen].sort()).toEqual(['boss', 'champion', 'make', 'win']);
      }
      if (name === 'middle') expect(seen).toContain('find');
    });
  }

  it('is the same for the same seed', () => {
    const run = (): string => {
      const rng = mulberry32(3);
      return JSON.stringify([0, 1, 2].map((t) => makeRequest(t, snap(middleSave()), rules, rng, new Set())));
    };
    expect(run()).toBe(run());
  });

  it('offers a feed only for a hungry giant on the board, once thumpadon is found', () => {
    const s = doneSave();
    s.board!.cells[0] = { kind: 'thumpadon', level: 10, mega: 2 };
    const rng = mulberry32(1);
    const got = new Set<string>();
    for (let i = 0; i < 100; i++) got.add(makeRequest(2, snap(s), rules, rng, new Set()).type);
    expect(got).toContain('feed');
    const locked = { ...s, found: s.found.filter((k) => k !== 'thumpadon:10') };
    for (let i = 0; i < 100; i++) expect(makeRequest(2, snap(locked), rules, rng, new Set()).type).not.toBe('feed');
  });
});

describe('progress', () => {
  const merge = (kind: string, level: number): BoardEvent => ({ type: 'merge', from: 0, to: 1, kind, level, chain: false });

  it('counts only what an action newly made', () => {
    const s = slots(req({ level: 3 }), req({ type: 'find', kind: 'steam', level: 4 }), req({ type: 'champion', kind: 'fire', level: 10 }));
    expect(advanceRequests(s, { events: [{ type: 'move', from: 0, to: 1 }] })).toBe(s);
    expect(advanceRequests(s, { events: [{ type: 'sell', from: 0, kind: 'fire', level: 3, coins: 9 }] })).toBe(s);
    expect(advanceRequests(s, { events: [{ type: 'rescue', index: 0, kind: 'fire', level: 3, cleared: false }] })).toBe(s);
    for (const events of [
      [merge('fire', 3)],
      [{ type: 'hatch', index: 0, kind: 'fire', level: 3, lucky: false }],
    ] as BoardEvent[][]) expect(advanceRequests(s, { events })[0]!.progress).toBe(1);
    expect(advanceRequests(s, { events: [{ type: 'mix', from: 0, to: 1, a: 'fire', b: 'water', kind: 'steam', level: 4 }] })[1]!.progress).toBe(1);
    expect(advanceRequests(s, { events: [{ type: 'champion', from: 0, to: 1, kind: 'fire', level: 10 }] })[2]!.progress).toBe(1);
  });

  it('counts fights, bosses, feeding, and several at once, never past the end', () => {
    let s = slots(req({ type: 'win', kind: '', level: 0 }), req({ type: 'win', kind: '', level: 0, count: 3 }), req({ type: 'boss', kind: '', level: 20 }));
    s = advanceRequests(s, { win: { fightLevel: 10, boss: true } });
    expect(s.map((r) => r!.progress)).toEqual([1, 1, 0]);
    s = advanceRequests(s, { win: { fightLevel: 20, boss: true } });
    expect(s.map((r) => r!.progress)).toEqual([1, 2, 1]);
    const f = slots(req({ type: 'feed', kind: 'thumpadon', level: 2 }));
    expect(advanceRequests(f, { events: [{ type: 'mega', from: 0, to: 1, kind: 'thumpadon', level: 10, mega: 2, eaten: 'fire' }] })[0]!.progress).toBe(1);
    expect(advanceRequests(slots(req({}), req({})), { events: [merge('fire', 2)] }).map((r) => r && r.progress)).toEqual([1, 1, null]);
  });

  it('counts merges and mixes for a new player, not moves or eggs', () => {
    expect(countMerges([merge('fire', 2), { type: 'move', from: 0, to: 1 }, { type: 'hatch', index: 0, kind: 'fire', level: 1, lucky: false }])).toBe(1);
  });

  it('finds the next boss', () => {
    expect(nextBossLevel(1, rules, false)).toBe(10);
    expect(nextBossLevel(10, rules, false)).toBe(10);
    expect(nextBossLevel(131, rules, true)).toBe(140);
  });
});

describe('friends in the save', () => {
  const rng = mulberry32(2);

  it('a new player meets them one at a time after 3, 6 and 9 merges', () => {
    const count = (n: number): number => updateFriends({ ...newSave(), friendMerges: n }, rng, rules).save.requests.filter(Boolean).length;
    expect([0, 2, 3, 6, 9].map(count)).toEqual([0, 0, 1, 2, 3]);
    expect(friendsAwake(newSave())).toBe(0);
    let s = newSave();
    for (let i = 0; i < 3; i++) s = updateFriends(s, rng, rules, { events: [{ type: 'merge', from: 0, to: 1, kind: 'fire', level: 2, chain: false }] }).save;
    expect(s.friendMerges).toBe(3);
    expect(s.requests.filter(Boolean)).toHaveLength(1);
    // The merge that brought him does not count for him.
    expect(s.requests[0]!.progress).toBe(0);
  });

  it('an old save gets three fresh requests', () => {
    const old = migrateSave({ version: 1, best: { fire: 7 }, found: ['fire:7'], fightLevel: 9 })!;
    expect(old.requests).toEqual([null, null, null]);
    expect(old.requestsDone).toBe(0);
    const out = updateFriends({ ...old, board: createBoard(5, 4) }, rng, rules);
    expect(out.save.requests.filter(Boolean)).toHaveLength(3);
    expect(out.fresh).toEqual([0, 1, 2]);
    expect(updateFriends(out.save, rng, rules).save).toBe(out.save);
  });

  it('replaces silently what became impossible, but never a finished one', () => {
    let s: SaveData = { ...middleSave(), friendMerges: 9, requests: slots(req({ level: 1 }), req({ type: 'boss', kind: '', level: 10, progress: 1 }), req({ type: 'feed', kind: 'thumpadon', level: 3 })) };
    s = updateFriends(s, rng, rules).save;
    expect(s.requests[0]).not.toEqual(req({ level: 1 }));
    expect(s.requests[1]).toEqual(req({ type: 'boss', kind: '', level: 10, progress: 1 }));
    expect(s.requests[2]!.type).not.toBe('feed');
  });

  it('keeps a low wish while the board can still make it', () => {
    const board: Board = createBoard(5, 4);
    board.cells[0] = { kind: 'fire', level: 2 };
    board.cells[1] = { kind: 'fire', level: 2 };
    const r = req({ level: 3 });
    expect(isPossible(r, snap({ ...middleSave(), board }), rules)).toBe(true);
    expect(isPossible(r, snap(middleSave()), rules)).toBe(false);
  });

  it('collects once only, and not before it is done', () => {
    const s = updateFriends({ ...middleSave() }, rng, rules).save;
    expect(collectFriend(s, 0, rng, rules)).toBeNull();
    const ready = { ...s, requests: finishRequests(s.requests) };
    const out = collectFriend(ready, 2, rng, rules)!;
    expect(out.save.luckyEggs).toBe(3);
    expect(isDone(out.save.requests[2]!)).toBe(false);
    expect(collectFriend(out.save, 2, rng, rules)).toBeNull();
    expect(swapFriend(ready, 1, rng, rules)).toBeNull(); // a finished one is collected, not swapped
  });

  it('survives storing, and repairs junk', () => {
    const s = updateFriends({ ...middleSave(), requestsDone: 12 }, rng, rules).save;
    expect(migrateSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
    const bad = migrateSave({ requests: [{ type: 'nope' }, { type: 'win', kind: '', level: 0, count: 3, progress: 9 }, 5], requestsDone: -4, friendMerges: 'x' })!;
    expect(bad.requests).toEqual([null, { type: 'win', kind: '', level: 0, count: 3, progress: 3, face: '' }, null]);
    expect(bad.requestsDone).toBe(0);
    expect(bad.friendMerges).toBe(0);
    expect(migrateSave({ requests: 'x' })!.requests).toEqual([null, null, null]);
    const unknown = updateFriends({ ...middleSave(), requests: slots(req({ kind: 'snowball' })) }, rng, rules).save;
    expect(unknown.requests[0]!.kind).not.toBe('snowball');
  });

  it('a shop purchase counts in the save it is bought into', () => {
    const save = { ...middleSave(), coins: 100_000, requests: slots(req({ level: 6 })) };
    const out = visitBuy(startVisit(save, save.board!), { type: 'creature', kind: 'fire', level: 6, price: 1 }, rng, rules);
    expect(out.visit.save.requests[0]!.progress).toBe(1);
  });

  it('logs a milestone every 5 done', () => {
    const ids = milestoneIds({ ...defaultSave(), requestsDone: 11 }, data).filter((i) => i.startsWith('requests:'));
    expect(ids).toEqual(['requests:5', 'requests:10']);
    expect(milestoneLabel('requests:5', data)).toBe('5 friend requests done');
  });

  it('the price of a reward follows his fight level', () => {
    expect(requestReward(0, 20, rules).coins).toBe(fightCoins('win', 20, false, rules));
  });
});
