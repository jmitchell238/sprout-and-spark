import { describe, expect, it } from 'vitest';
import {
  canTap,
  createBoard,
  creaturesMade,
  dragMerge,
  eggLevel,
  emptyCount,
  findMatch,
  giftLuckyEgg,
  championKinds,
  gridForFightLevel,
  isStuck,
  moveTo,
  rescueBoard,
  resizeBoard,
  spawnEggs,
  tapMerge,
  updateBest,
  type Board,
  type Cell,
  type Rules,
} from '../src/sim/board';
import { mulberry32 } from '../src/sim/rng';

const rules: Rules = {
  maxLevel: 5,
  champion: { powerMultiplier: 2 },
  mixes: [
    { a: 'fire', b: 'water', result: 'steam' },
    { a: 'fire', b: 'earth', result: 'lava' },
  ],
  egg: {
    levelBelowBest: 2,
    minLevel: 1,
    luckyChance: 0.2,
    luckyLevelBonus: 1,
    elements: [
      { id: 'fire', weight: 1 },
      { id: 'water', weight: 1 },
      { id: 'earth', weight: 1 },
      { id: 'air', weight: 1 },
    ],
  },
};

/** Build a board from rows of 'kind:level' strings or '.' for empty. */
function make(rowsText: string[][]): Board {
  const rows = rowsText.length;
  const cols = rowsText[0]!.length;
  const cells: Cell[] = rowsText.flat().map((t) => {
    if (t === '.') return null;
    const [kind, level] = t.split(':');
    // A trailing * marks a champion, e.g. 'fire:5*'.
    return t.endsWith('*') ? { kind: kind!, level: parseInt(level!, 10), champion: true as const } : { kind: kind!, level: Number(level) };
  });
  return { cols, rows, cells };
}

describe('createBoard / resize / grid', () => {
  it('starts empty', () => {
    const b = createBoard(4, 3);
    expect(b.cells).toHaveLength(12);
    expect(emptyCount(b)).toBe(12);
  });
  it('resize keeps pieces in the same row and column and never shrinks', () => {
    const b = make([
      ['fire:1', '.'],
      ['.', 'water:2'],
    ]);
    const bigger = resizeBoard(b, 3, 3);
    expect(bigger.cols).toBe(3);
    expect(bigger.cells[0]).toEqual({ kind: 'fire', level: 1 });
    expect(bigger.cells[1 * 3 + 1]).toEqual({ kind: 'water', level: 2 });
    expect(resizeBoard(bigger, 2, 2).cols).toBe(3);
  });
  it('gridForFightLevel follows the growth steps', () => {
    const growth = [
      { atFightLevel: 4, cols: 4, rows: 4 },
      { atFightLevel: 8, cols: 5, rows: 4 },
    ];
    const start = { cols: 4, rows: 3 };
    expect(gridForFightLevel(start, growth, 1)).toEqual(start);
    expect(gridForFightLevel(start, growth, 4)).toEqual({ cols: 4, rows: 4 });
    expect(gridForFightLevel(start, growth, 99)).toEqual({ cols: 5, rows: 4 });
  });
});

describe('eggs', () => {
  it('level is best minus 2, at least 1', () => {
    expect(eggLevel('fire', {}, rules, false)).toBe(1);
    expect(eggLevel('fire', { fire: 3 }, rules, false)).toBe(1);
    expect(eggLevel('fire', { fire: 5 }, rules, false)).toBe(3);
  });
  it('lucky adds one and is capped at the top level', () => {
    expect(eggLevel('fire', { fire: 5 }, rules, true)).toBe(4);
    expect(eggLevel('fire', { fire: 99 }, rules, true)).toBe(5);
    expect(eggLevel('fire', {}, rules, true)).toBe(2);
  });
  it('hatches ONE creature in the first empty cell and leaves the rest alone', () => {
    const b = make([
      ['fire:3', '.', '.'],
      ['.', '.', 'air:2'],
    ]);
    const r = spawnEggs(b, mulberry32(1), {}, rules);
    expect(emptyCount(r.board)).toBe(3);
    expect(r.board.cells[0]).toEqual({ kind: 'fire', level: 3 });
    expect(r.board.cells[1]).not.toBeNull();
    expect(r.board.cells[2]).toBeNull();
    expect(r.board.cells[5]).toEqual({ kind: 'air', level: 2 });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ type: 'hatch', index: 1 });
  });
  it('a full board comes back unchanged with no events', () => {
    const full = make([['fire:1', 'air:2']]);
    const r = spawnEggs(full, mulberry32(1), {}, rules);
    expect(r.board).toBe(full);
    expect(r.events).toEqual([]);
  });
  it('is deterministic for a seed and does not change the input board', () => {
    const b = createBoard(4, 3);
    const a1 = spawnEggs(b, mulberry32(42), {}, rules);
    const a2 = spawnEggs(b, mulberry32(42), {}, rules);
    expect(a1.board).toEqual(a2.board);
    expect(emptyCount(b)).toBe(12);
    const other = spawnEggs(b, mulberry32(43), {}, rules);
    expect(other.board).not.toEqual(a1.board);
  });
  it('about 1 in 5 is lucky over many eggs, and lucky ones are one level higher', () => {
    const rng = mulberry32(7);
    let lucky = 0;
    let total = 0;
    for (let n = 0; n < 1000; n++) {
      const r = spawnEggs(createBoard(5, 5), rng, { fire: 6, water: 6, earth: 6, air: 6 }, rules);
      for (const e of r.events) {
        if (e.type !== 'hatch') continue;
        total++;
        expect(e.level).toBe(e.lucky ? 5 : 4);
        if (e.lucky) lucky++;
      }
    }
    expect(lucky / total).toBeGreaterThan(0.17);
    expect(lucky / total).toBeLessThan(0.23);
  });
  it('marks lucky pieces and uses every element', () => {
    const rng = mulberry32(3);
    let board = createBoard(5, 5);
    for (let n = 0; n < 25; n++) {
      const r = spawnEggs(board, rng, {}, rules);
      for (const e of r.events) if (e.type === 'hatch') expect(r.board.cells[e.index]!.lucky === true).toBe(e.lucky);
      board = r.board;
    }
    expect(new Set(board.cells.map((c) => c!.kind)).size).toBe(4);
  });
  it('ignores elements with zero weight', () => {
    const only: Rules = { ...rules, egg: { ...rules.egg, elements: [{ id: 'fire', weight: 0 }, { id: 'air', weight: 3 }] } };
    const rng = mulberry32(5);
    let board = createBoard(5, 5);
    for (let n = 0; n < 25; n++) board = spawnEggs(board, rng, {}, only).board;
    expect(board.cells.every((c) => c!.kind === 'air')).toBe(true);
  });
  it('throws if nothing can hatch', () => {
    const none: Rules = { ...rules, egg: { ...rules.egg, elements: [{ id: 'fire', weight: 0 }] } };
    expect(() => spawnEggs(createBoard(2, 2), mulberry32(1), {}, none)).toThrow();
  });
});

describe('eggs that vary', () => {
  const mixed = (helper: number): Rules => ({ ...rules, maxLevel: 10, egg: { ...rules.egg, luckyChance: 0, mix: { topLevel: 6, spread: 3, rarer: 0.5, helper } } });
  const best = { fire: 10, water: 10, earth: 10, air: 10 };
  const empty = make([['.', '.', '.']]);
  const share = (b: Board, r: Rules, force = 0): Record<number, number> => {
    const rng = mulberry32(5);
    const n: Record<number, number> = {};
    for (let i = 0; i < 4000; i++) {
      const e = spawnEggs(b, rng, best, r, force).events[0]!;
      if (e.type === 'hatch') n[e.level] = (n[e.level] ?? 0) + 1 / 4000;
    }
    return n;
  };
  it('each level up is half as likely, and none is above the top', () => {
    const n = share(empty, mixed(0));
    expect(Object.keys(n)).toEqual(['4', '5', '6']);
    expect(n[4]).toBeCloseTo(4 / 7, 1);
    expect(n[5]).toBeCloseTo(2 / 7, 1);
    expect(n[6]).toBeCloseTo(1 / 7, 1);
  });
  it('a lucky one is a level better, so 7 is the most', () => {
    expect(Object.keys(share(empty, mixed(0), 1))).toEqual(['5', '6', '7']);
    const gift = giftLuckyEgg(empty, mulberry32(3), best, mixed(0)).events[0]!;
    expect(gift.type === 'hatch' && gift.level >= 5 && gift.level <= 7).toBe(true);
  });
  it('starts at level 1 for a new player', () => {
    const e = spawnEggs(empty, mulberry32(1), {}, mixed(1)).events[0]!;
    expect(e.type === 'hatch' && e.level).toBe(1);
  });
  it('a helper egg matches a creature without a partner, never one an egg cannot be', () => {
    const e = spawnEggs(make([['fire:2', '.', 'fire:9']]), mulberry32(1), best, mixed(1)).events[0]!;
    expect(e).toMatchObject({ type: 'hatch', kind: 'fire', level: 2 });
    const pair = spawnEggs(make([['fire:2', '.', 'fire:2']]), mulberry32(1), best, mixed(1)).events[0]!;
    expect(pair.type === 'hatch' && pair.level).toBeGreaterThanOrEqual(4);
  });
});

describe('forceLucky and giftLuckyEgg', () => {
  it('forceLucky 0 gives exactly the same result as before', () => {
    const b = createBoard(4, 3);
    expect(spawnEggs(b, mulberry32(9), {}, rules, 0)).toEqual(spawnEggs(b, mulberry32(9), {}, rules));
  });
  it('forceLucky makes the single hatch lucky and uses the same rng draws', () => {
    const b = createBoard(4, 3);
    const best = { fire: 5, water: 5, earth: 5, air: 5 };
    const plain = spawnEggs(b, mulberry32(9), best, rules);
    const forced = spawnEggs(b, mulberry32(9), best, rules, 3);
    expect(forced.events).toHaveLength(1);
    expect(forced.events[0]).toMatchObject({ type: 'hatch', index: 0, lucky: true });
    expect(forced.board.cells[0]!.kind).toBe(plain.board.cells[0]!.kind);
    expect(forced.board.cells[0]!.lucky).toBe(true);
  });
  it('forceLucky on a full board hatches nothing', () => {
    const full = make([['fire:1', 'air:2']]);
    expect(spawnEggs(full, mulberry32(1), {}, rules, 5).events).toEqual([]);
  });
  it('gift egg hatches one lucky egg in the first empty cell', () => {
    const b = make([
      ['fire:3', '.', '.'],
      ['.', '.', 'air:2'],
    ]);
    const r = giftLuckyEgg(b, mulberry32(4), { fire: 6, water: 6, earth: 6, air: 6 }, rules);
    expect(r.events).toHaveLength(1);
    const e = r.events[0]!;
    expect(e.type === 'hatch' && e.index === 1 && e.lucky && e.level === 5).toBe(true);
    expect(emptyCount(r.board)).toBe(emptyCount(b) - 1);
    expect(r.board.cells[1]).toMatchObject({ level: 5, lucky: true });
    expect(b.cells[1]).toBeNull();
  });
  it('gift egg on a full board changes nothing', () => {
    const full = make([['fire:1', 'air:2']]);
    const r = giftLuckyEgg(full, mulberry32(2), {}, rules);
    expect(r.board).toBe(full);
    expect(r.events).toEqual([]);
  });
});

describe('tapMerge', () => {
  it('merges the tapped creature with its match into one a level higher at the tapped cell', () => {
    const b = make([['fire:1', 'air:1', 'fire:1']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board.cells).toEqual([{ kind: 'fire', level: 2 }, { kind: 'air', level: 1 }, null]);
    expect(r.events).toEqual([{ type: 'merge', from: 2, to: 0, kind: 'fire', level: 2, chain: false }]);
  });
  it('picks the nearest match, ties to the lower index', () => {
    const b = make([
      ['fire:1', '.', 'fire:1'],
      ['.', '.', '.'],
      ['fire:1', '.', '.'],
    ]);
    expect(findMatch(b, 0, rules)).toBe(2);
    const near = make([['fire:1', '.', 'fire:1', 'fire:1']]);
    expect(findMatch(near, 3, rules)).toBe(2);
    const far = make([['fire:1', '.', '.', 'fire:1', 'fire:1']]);
    expect(findMatch(far, 0, rules)).toBe(3);
  });
  it('does nothing without a match', () => {
    const b = make([['fire:1', 'fire:2', 'air:1']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board).toBe(b);
    expect(r.events).toEqual([]);
    expect(canTap(b, 0, rules)).toBe(false);
  });
  it('does nothing on an empty cell', () => {
    const b = make([['.', 'fire:1']]);
    expect(tapMerge(b, 0, rules).events).toEqual([]);
  });
  it('does not change the input board', () => {
    const b = make([['fire:1', 'fire:1']]);
    const before = JSON.stringify(b);
    tapMerge(b, 0, rules);
    expect(JSON.stringify(b)).toBe(before);
  });
  it('two identical top level creatures can be tapped (they make a champion, see below)', () => {
    const b = make([['fire:5', 'fire:5']]);
    expect(canTap(b, 0, rules)).toBe(true);
    expect(findMatch(b, 0, rules)).toBe(1);
  });
  it('two different kinds at the top level do not combine', () => {
    const b = make([['fire:5', 'water:5', 'steam:5', 'lava:5']]);
    for (let i = 0; i < 4; i++) expect(canTap(b, i, rules)).toBe(false);
    expect(tapMerge(b, 0, rules).events).toEqual([]);
    expect(dragMerge(b, 0, 1, rules).events).toEqual([]);
    expect(dragMerge(b, 2, 3, rules).events).toEqual([]);
  });
  it('no automatic chains: a new match stays put and waits for a tap', () => {
    const b = make([['fire:1', 'fire:1', 'fire:2', 'fire:3']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board.cells).toEqual([{ kind: 'fire', level: 2 }, null, { kind: 'fire', level: 2 }, { kind: 'fire', level: 3 }]);
    expect(r.events).toHaveLength(1);
    expect(canTap(r.board, 0, rules)).toBe(true);
  });
  it('a lucky flag does not stick to the merged creature and does not block a match', () => {
    const b: Board = { cols: 2, rows: 1, cells: [{ kind: 'fire', level: 1, lucky: true }, { kind: 'fire', level: 1 }] };
    const r = tapMerge(b, 1, rules);
    expect(r.board.cells).toEqual([null, { kind: 'fire', level: 2 }]);
  });
});

describe('mixing', () => {
  it('two different elements at the same level mix into the hybrid one level up', () => {
    const b = make([['fire:2', 'water:2']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board.cells).toEqual([{ kind: 'steam', level: 3 }, null]);
    expect(r.events).toEqual([{ type: 'mix', from: 1, to: 0, a: 'water', b: 'fire', kind: 'steam', level: 3 }]);
  });
  it('the mix table works in both directions', () => {
    const b = make([['water:1', 'fire:1']]);
    expect(tapMerge(b, 0, rules).board.cells[0]).toEqual({ kind: 'steam', level: 2 });
  });
  it('a same-creature match is preferred over a mix', () => {
    const b = make([['fire:1', 'water:1', '.', 'fire:1']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board.cells[0]).toEqual({ kind: 'fire', level: 2 });
    expect(r.board.cells[1]).toEqual({ kind: 'water', level: 1 });
  });
  it('different levels do not mix', () => {
    expect(tapMerge(make([['fire:1', 'water:2']]), 0, rules).events).toEqual([]);
  });
  it('pairs not in the table do not mix', () => {
    expect(tapMerge(make([['water:1', 'earth:1']]), 0, rules).events).toEqual([]);
  });
  it('hybrids do not mix with anything, but two equal hybrids merge', () => {
    expect(tapMerge(make([['steam:2', 'fire:2']]), 0, rules).events).toEqual([]);
    const r = tapMerge(make([['steam:2', 'steam:2']]), 0, rules);
    expect(r.board.cells).toEqual([{ kind: 'steam', level: 3 }, null]);
  });
  it('cannot mix past the top level', () => {
    expect(tapMerge(make([['fire:5', 'water:5']]), 0, rules).events).toEqual([]);
  });
  it('a mix does not pull in a matching hybrid by itself', () => {
    const b = make([['fire:1', 'water:1', 'steam:2']]);
    const r = tapMerge(b, 0, rules);
    expect(r.board.cells).toEqual([{ kind: 'steam', level: 2 }, null, { kind: 'steam', level: 2 }]);
    expect(r.events.map((e) => e.type)).toEqual(['mix']);
  });
  it('canTap is true for a match or a mix', () => {
    expect(canTap(make([['fire:1', 'fire:1']]), 0, rules)).toBe(true);
    expect(canTap(make([['fire:1', 'water:1']]), 1, rules)).toBe(true);
  });
});

describe('dragMerge', () => {
  it('the dragged creature lands on the target, so the child picks the partner', () => {
    const b = make([['fire:1', 'fire:1', 'fire:1']]);
    const r = dragMerge(b, 0, 2, rules);
    expect(r.board.cells).toEqual([null, { kind: 'fire', level: 1 }, { kind: 'fire', level: 2 }]);
  });
  it('mixes by drag and refuses non-matches', () => {
    expect(dragMerge(make([['fire:1', 'earth:1']]), 0, 1, rules).board.cells[1]).toEqual({ kind: 'lava', level: 2 });
    const b = make([['fire:1', 'air:1']]);
    expect(dragMerge(b, 0, 1, rules).board).toBe(b);
    expect(dragMerge(b, 0, 0, rules).events).toEqual([]);
  });
});

describe('progress helpers', () => {
  it('updateBest raises pure element levels only', () => {
    const best = updateBest(
      { fire: 2 },
      [
        { type: 'merge', from: 1, to: 0, kind: 'fire', level: 3, chain: false },
        { type: 'mix', from: 1, to: 0, a: 'fire', b: 'water', kind: 'steam', level: 4 },
        { type: 'hatch', index: 2, kind: 'water', level: 1, lucky: false },
      ],
      rules,
    );
    expect(best).toEqual({ fire: 3, water: 1 });
  });
  it('updateBest never lowers a level', () => {
    expect(updateBest({ fire: 4 }, [{ type: 'hatch', index: 0, kind: 'fire', level: 1, lucky: false }], rules)).toEqual({ fire: 4 });
  });
  it('creaturesMade lists each distinct creature once', () => {
    const made = creaturesMade([
      { type: 'hatch', index: 0, kind: 'fire', level: 1, lucky: false },
      { type: 'hatch', index: 1, kind: 'fire', level: 1, lucky: false },
      { type: 'merge', from: 1, to: 0, kind: 'fire', level: 2, chain: false },
    ]);
    expect(made).toEqual([{ kind: 'fire', level: 1 }, { kind: 'fire', level: 2 }]);
  });
});

describe('a short play-through', () => {
  it('eggs then repeated taps always keep the total creature count falling and never break the board', () => {
    const rng = mulberry32(99);
    let board = createBoard(4, 3);
    let best = {};
    for (let round = 0; round < 30; round++) {
      const eggs = spawnEggs(board, rng, best, rules);
      board = eggs.board;
      best = updateBest(best, eggs.events, rules);
      for (let i = 0; i < board.cells.length; i++) {
        const before = board.cells.filter(Boolean).length;
        const r = tapMerge(board, i, rules);
        expect(r.board.cells.filter(Boolean).length).toBeLessThanOrEqual(before);
        board = r.board;
        best = updateBest(best, r.events, rules);
      }
      expect(board.cells).toHaveLength(12);
    }
  });
});


describe('level 10s make a champion', () => {
  it('a tap on an element pair leaves one champion at the tapped cell and empties the other', () => {
    const b = make([['fire:5', 'air:2', 'fire:5']]);
    const r = tapMerge(b, 0, rules);
    expect(r.events).toEqual([{ type: 'champion', from: 2, to: 0, kind: 'fire', level: 5 }]);
    expect(r.board.cells[0]).toEqual({ kind: 'fire', level: 5, champion: true });
    expect(r.board.cells[1]).toEqual({ kind: 'air', level: 2 });
    expect(r.board.cells[2]).toBeNull();
    expect(b.cells[0]).toEqual({ kind: 'fire', level: 5 }); // input untouched
  });
  it('a drag onto the partner makes a champion too, for a hybrid as well', () => {
    const r = dragMerge(make([['steam:5', 'steam:5', '.']]), 0, 1, rules);
    expect(r.events).toEqual([{ type: 'champion', from: 0, to: 1, kind: 'steam', level: 5 }]);
    expect(r.board.cells).toEqual([null, { kind: 'steam', level: 5, champion: true }, null]);
    expect(championKinds(r.events)).toEqual(['steam']);
  });
  it('a hybrid pair taps into a champion', () => {
    const r = tapMerge(make([['lava:5', 'lava:5']]), 1, rules);
    expect(r.events[0]).toMatchObject({ type: 'champion', kind: 'lava' });
  });
  it('no lucky egg, no hatch, no pending eggs', () => {
    const r = tapMerge(make([['fire:5', 'fire:5']]), 0, rules);
    expect(r.events).toHaveLength(1);
    expect(r).not.toHaveProperty('pendingLucky');
  });
  it('a champion does not combine or mix with a top level creature or another champion', () => {
    const b = make([['fire:5*', 'fire:5', 'fire:5*', 'water:5*']]);
    for (let i = 0; i < 4; i++) expect(canTap(b, i, rules)).toBe(i === 99);
    expect(findMatch(b, 0, rules)).toBeNull();
    expect(tapMerge(b, 0, rules).events).toEqual([]);
    expect(dragMerge(b, 0, 1, rules).events).toEqual([]);
    expect(dragMerge(b, 0, 2, rules).events).toEqual([]);
    expect(dragMerge(b, 2, 3, rules).events).toEqual([]);
  });
  it('a champion does not stop two plain level 10s from combining', () => {
    const b = make([['fire:5*', 'fire:5', 'fire:5']]);
    expect(canTap(b, 1, rules)).toBe(true);
    expect(findMatch(b, 1, rules)).toBe(2);
    expect(canTap(b, 0, rules)).toBe(false);
  });
  it('a champion can be moved', () => {
    const r = moveTo(make([['fire:5*', '.']]), 0, 1);
    expect(r.board.cells).toEqual([null, { kind: 'fire', level: 5, champion: true }]);
  });
  it('no chain afterwards: a second top level pair waits for its own tap', () => {
    const r = tapMerge(make([['fire:5', 'fire:5', 'water:5', 'water:5']]), 0, rules);
    expect(championKinds(r.events)).toEqual(['fire']);
    expect(r.board.cells[2]).toEqual({ kind: 'water', level: 5 });
    expect(canTap(r.board, 2, rules)).toBe(true);
  });
  it('making a champion is not a new creature or a new best', () => {
    const r = tapMerge(make([['fire:5', 'fire:5']]), 0, rules);
    expect(creaturesMade(r.events)).toEqual([]);
    expect(updateBest({}, r.events, rules)).toEqual({});
  });
  it('championKinds lists each kind once, in order', () => {
    const ev = [
      { type: 'champion' as const, from: 0, to: 1, kind: 'fire', level: 5 },
      { type: 'champion' as const, from: 2, to: 3, kind: 'steam', level: 5 },
      { type: 'champion' as const, from: 4, to: 5, kind: 'fire', level: 5 },
    ];
    expect(championKinds(ev)).toEqual(['fire', 'steam']);
    expect(championKinds([])).toEqual([]);
  });
  it('a full board of champions and unmatched pieces is stuck, and rescue never touches a champion', () => {
    const big: Rules = { ...rules, maxLevel: 10 };
    const b = make([
      ['fire:10*', 'water:10*', 'fire:10*'],
      ['air:4', 'earth:3', 'steam:5'],
    ]);
    expect(isStuck(b, big)).toBe(true);
    const r = rescueBoard(b, big);
    expect(r.events).toHaveLength(1);
    for (let i = 0; i < 3; i++) expect(r.board.cells[i]).toEqual(b.cells[i]);
    // all champions: nothing to rescue
    const all = make([['fire:10*', 'water:10*']]);
    expect(isStuck(all, big)).toBe(true);
    expect(rescueBoard(all, big)).toEqual({ board: all, events: [] });
  });
  it('a full board with a top level pair is not stuck', () => {
    const b = make([
      ['fire:5', 'fire:5', 'water:5'],
      ['air:4', 'earth:3', 'steam:5'],
    ]);
    expect(isStuck(b, rules)).toBe(false);
    const stuck = make([
      ['fire:5', 'water:5', 'earth:5'],
      ['air:4', 'earth:3', 'steam:5'],
    ]);
    expect(isStuck(stuck, rules)).toBe(true);
  });
});

describe('stuck board rescue', () => {
  const big: Rules = { ...rules, maxLevel: 10 };
  // Row-major 4x3: nothing matches or mixes (hybrids never mix, different levels).
  const stuckRows = [
    ['fire:5', 'mud:5', 'lava:5', 'steam:5'],
    ['air:1', 'water:4', 'cloud:6', 'fire:7'],
    ['dust:4', 'fire:6', 'water:2', 'rain:7'],
  ];

  it('detects a full board with no moves', () => {
    expect(isStuck(make(stuckRows), big)).toBe(true);
  });
  it('is not stuck with an empty cell, a match or a mix', () => {
    const empty = make(stuckRows);
    empty.cells[0] = null;
    expect(isStuck(empty, big)).toBe(false);
    const match = make(stuckRows);
    match.cells[0] = { kind: 'water', level: 4 };
    expect(isStuck(match, big)).toBe(false);
    const mix = make(stuckRows);
    mix.cells[0] = { kind: 'water', level: 1 }; // water1 + air1? no rule, so use fire1 + water1
    mix.cells[4] = { kind: 'fire', level: 1 };
    expect(isStuck(mix, big)).toBe(false);
  });
  it('rescue of the screenshot board turns the lowest creature into a copy of the lowest other one', () => {
    const b = make(stuckRows);
    const r = rescueBoard(b, big);
    expect(r.events).toEqual([{ type: 'rescue', index: 4, kind: 'water', level: 2, cleared: false }]);
    expect(r.board.cells[4]).toEqual({ kind: 'water', level: 2 });
    expect(b.cells[4]).toEqual({ kind: 'air', level: 1 }); // input untouched
    expect(canTap(r.board, 4, big)).toBe(true);
    expect(isStuck(r.board, big)).toBe(false);
  });
  it('ties go to the nearest, then the lowest index', () => {
    const b = make([
      ['fire:1', 'mud:3', 'lava:4', 'steam:5'],
      ['cloud:6', 'dust:7', 'rain:8', 'earth:3'],
      ['air:9', 'fire:6', 'water:7', 'fire:8'],
    ]);
    expect(isStuck(b, big)).toBe(true);
    const r = rescueBoard(b, big);
    expect(r.events[0]).toMatchObject({ index: 0, kind: 'mud', level: 3 }); // mud3 is nearer than earth3
  });
  it('empties the cell when every other creature is at the top level', () => {
    const b = make([
      ['fire:3', 'mud:10', 'lava:10', 'steam:10'],
      ['cloud:10', 'dust:10', 'rain:10', 'earth:10'],
      ['air:10', 'fire:10', 'water:10', 'water:9'],
    ].map((r) => r));
    b.cells[11] = { kind: 'ghost', level: 10 }; // every level 10 is a different kind, so no pair either
    expect(isStuck(b, big)).toBe(true);
    const r = rescueBoard(b, big);
    expect(r.events).toEqual([{ type: 'rescue', index: 0, kind: 'fire', level: 3, cleared: true }]);
    expect(r.board.cells[0]).toBeNull();
  });
  it('leaves a board that is not stuck alone', () => {
    const b = createBoard(4, 3);
    const r = rescueBoard(b, big);
    expect(r.board).toBe(b);
    expect(r.events).toEqual([]);
  });
  it('a rescue counts toward best and found', () => {
    const r = rescueBoard(make(stuckRows), big);
    expect(updateBest({}, r.events, big)).toEqual({ water: 2 });
    expect(creaturesMade(r.events)).toEqual([{ kind: 'water', level: 2 }]);
    const cleared = rescueBoard(
      make([
        ['fire:3', 'mud:10', 'lava:10', 'steam:10'],
        ['cloud:10', 'dust:10', 'rain:10', 'earth:10'],
        ['air:10', 'fire:10', 'water:10', 'ghost:10'],
      ]),
      big,
    );
    expect(updateBest({}, cleared.events, big)).toEqual({});
    expect(creaturesMade(cleared.events)).toEqual([]);
  });

  it('random play never reaches a dead board', () => {
    const sizes: [number, number][] = [
      [4, 3],
      [4, 4],
      [5, 5],
    ];
    const t0 = Date.now();
    for (let seed = 1; seed <= 2000; seed++) {
      const rng = mulberry32(seed);
      const [cols, rows] = sizes[seed % sizes.length]!;
      let board = createBoard(cols, rows);
      let best: Record<string, number> = {};
      for (let step = 0; step < 200; step++) {
        const roll = rng();
        let result;
        if (isStuck(board, big)) result = rescueBoard(board, big);
        else if (roll < 0.3 && emptyCount(board) > 0) result = spawnEggs(board, rng, best, big);
        else if (roll < 0.75) result = tapMerge(board, Math.floor(rng() * board.cells.length), big);
        else result = dragMerge(board, Math.floor(rng() * board.cells.length), Math.floor(rng() * board.cells.length), big);
        board = result.board;
        best = updateBest(best, result.events, big);
        if (emptyCount(board) === 0 && isStuck(board, big)) {
          expect(rescueBoard(board, big).events.length, `seed ${seed} step ${step}`).toBeGreaterThan(0);
        }
        if (emptyCount(board) === 0) {
          const anyTap = board.cells.some((_, i) => canTap(board, i, big));
          expect(anyTap || rescueBoard(board, big).events.length > 0, `dead at seed ${seed} step ${step}`).toBe(true);
        }
      }
    }
    console.log(`random rescue test ms: ${Date.now() - t0}`);
  });
});

describe('moveTo', () => {
  it('moves a creature into an empty cell and says so', () => {
    const b = make([['fire:1', '.', 'water:2']]);
    const r = moveTo(b, 0, 1);
    expect(r.board.cells).toEqual([null, { kind: 'fire', level: 1 }, { kind: 'water', level: 2 }]);
    expect(r.events).toEqual([{ type: 'move', from: 0, to: 1 }]);
    expect(b.cells[0]).toEqual({ kind: 'fire', level: 1 }); // the old board is untouched
    expect(creaturesMade(r.events)).toEqual([]);
    expect(updateBest({ fire: 1 }, r.events, rules)).toEqual({ fire: 1 });
  });

  it('does nothing for an occupied target, the same cell, an empty source or a bad index', () => {
    const b = make([['fire:1', 'water:2', '.', '.']]);
    expect(moveTo(b, 0, 1).events).toEqual([]);
    expect(moveTo(b, 0, 0).events).toEqual([]);
    expect(moveTo(b, 2, 3).events).toEqual([]);
    expect(moveTo(b, 0, 9).events).toEqual([]);
    expect(moveTo(b, 0, 1).board).toBe(b);
  });

  it('is deterministic', () => {
    const b = make([['fire:1', '.']]);
    expect(moveTo(b, 0, 1)).toEqual(moveTo(b, 0, 1));
  });
});
