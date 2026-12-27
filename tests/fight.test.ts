import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { createBoard, resizeBoard, type Board, type Piece } from '../src/sim/board';
import { TICK_SECONDS, creaturePower, enemyStrength, enemyTeamFor, simulateFight, teamStrength, strengthMultiplier } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { gridForFightLevel } from '../src/sim/board';
import { rulesFromData, type FightRules } from '../src/sim/rules';
import { FightsFileSchema } from '../src/data/schema';
import originalFights from '../data/fights.original.json';

const data = loadGameData();
// The hand-made teams and the endless rule on their own: the curve that sets the strength in the game is laid over them and
// has its own tests (fight-curve.test.ts).
const inGame = rulesFromData(data);
const realRules: FightRules = { ...inGame, fight: { ...inGame.fight, curve: undefined } };
/** The pre-board-battle fight levels (1-4 enemies each); the sim tests below were written against them. */
const rules: FightRules = { ...realRules, fight: { ...realRules.fight, levels: originalFights.fights } };
const maxTicks = Math.round(rules.fight.fightSeconds / TICK_SECONDS);

function boardOf(...pieces: Piece[]): Board {
  const b = createBoard(4, 3);
  pieces.forEach((p, i) => (b.cells[i] = p));
  return b;
}
const p = (kind: string, level: number): Piece => ({ kind, level });

describe('power', () => {
  it('element power doubles every level', () => {
    for (let l = 1; l < 10; l++) expect(creaturePower('fire', l + 1, rules)).toBe(creaturePower('fire', l, rules) * 2);
    expect(creaturePower('water', 1, rules)).toBe(1);
    expect(creaturePower('air', 10, rules)).toBe(512);
  });
  it('a hybrid is 1.5x an element of the same level', () => {
    expect(rules.hybridPowerFactor).toBe(1.5);
    expect(creaturePower('steam', 1, rules)).toBe(1.5);
    expect(creaturePower('lava', 4, rules)).toBe(1.5 * 8);
  });
});

describe('champion power', () => {
  it('a champion fights with double the power of the same creature', () => {
    const mk = (champion: boolean): Board => {
      const b = createBoard(1, 1);
      b.cells[0] = champion ? { kind: 'fire', level: 6, champion: true } : { kind: 'fire', level: 6 };
      return b;
    };
    const plain = simulateFight(mk(false), 1, mulberry32(1), rules);
    const champ = simulateFight(mk(true), 1, mulberry32(1), rules);
    const dmg = (r: typeof plain) => r.events.find((e) => e.type === 'hit' && e.side === 'player') as Extract<(typeof plain.events)[number], { type: 'hit' }>;
    expect(dmg(champ).damage).toBeCloseTo(dmg(plain).damage * rules.champion.powerMultiplier, 6);
  });
});

describe('strength wheel', () => {
  it('all four directions give 1.5x', () => {
    expect(strengthMultiplier('water', 'fire', rules)).toBe(1.5);
    expect(strengthMultiplier('fire', 'earth', rules)).toBe(1.5);
    expect(strengthMultiplier('earth', 'air', rules)).toBe(1.5);
    expect(strengthMultiplier('air', 'water', rules)).toBe(1.5);
  });
  it('is 1x the other way, for the same element, and for hybrids', () => {
    expect(strengthMultiplier('fire', 'water', rules)).toBe(1);
    expect(strengthMultiplier('fire', 'fire', rules)).toBe(1);
    expect(strengthMultiplier('fire', 'air', rules)).toBe(1);
    expect(strengthMultiplier('steam', 'fire', rules)).toBe(1);
    expect(strengthMultiplier('fire', 'steam', rules)).toBe(1);
    expect(strengthMultiplier('steam', 'lava', rules)).toBe(1);
  });
});

describe('enemy teams', () => {
  it('level 1 is one water level 1', () => {
    expect(enemyTeamFor(1, rules)).toEqual({ boss: false, enemies: [{ kind: 'water', level: 1, power: 1, boss: false }] });
  });
  it('boss enemies have 3x power', () => {
    const t = enemyTeamFor(10, rules);
    expect(t.boss).toBe(true);
    expect(t.enemies[0]!.power).toBe(creaturePower('earth', 5, rules) * 3);
  });
  it('endless maps back onto the last 10 levels', () => {
    const kinds = (l: number) => enemyTeamFor(l, rules).enemies.map((e) => e.kind);
    expect(enemyTeamFor(30, rules).boss).toBe(true);
    expect(kinds(31)).toEqual(kinds(21));
    expect(enemyTeamFor(40, rules).boss).toBe(true);
    expect(kinds(40)).toEqual(kinds(30));
    expect(kinds(41)).toEqual(kinds(21));
    expect(kinds(55)).toEqual(kinds(25));
  });
  it('the boss flag carries over past the hand-made levels', () => {
    expect(enemyTeamFor(30, rules).enemies[0]!.power).toBe(creaturePower('earth', 10, rules) * 3);
    expect(enemyTeamFor(50, rules).boss).toBe(true);
  });
});

describe('simulateFight', () => {
  it('an empty board is too weak with no ticks', () => {
    expect(simulateFight(createBoard(4, 3), 1, mulberry32(1), rules)).toEqual({ result: 'tooWeak', ticks: 0, events: [] });
  });
  it('a couple of level 1 creatures win level 1', () => {
    const r = simulateFight(boardOf(p('fire', 1), p('earth', 1)), 1, mulberry32(1), rules);
    expect(r.result).toBe('win');
  });
  it('a strong team wins level 1 quickly and the enemy goes down', () => {
    const r = simulateFight(boardOf(p('fire', 3), p('air', 3)), 1, mulberry32(1), rules);
    expect(r.result).toBe('win');
    expect(r.events.some((e) => e.type === 'down' && e.side === 'enemy')).toBe(true);
    expect(r.ticks).toBeLessThan(maxTicks);
  });
  it('a weak team is too weak against the level 10 boss', () => {
    const r = simulateFight(boardOf(p('fire', 1), p('water', 1)), 10, mulberry32(1), rules);
    expect(r.result).toBe('tooWeak');
    expect(r.ticks).toBeLessThan(maxTicks);
    expect(r.events.filter((e) => e.type === 'down' && e.side === 'player')).toHaveLength(2);
  });
  it('a simultaneous wipe counts as a win', () => {
    // one level 1 water vs the level 1 water enemy: equal power, both fall on the same tick
    const r = simulateFight(boardOf(p('water', 1)), 1, mulberry32(1), rules);
    expect(r.result).toBe('win');
    const downs = r.events.filter((e) => e.type === 'down');
    expect(downs).toHaveLength(2);
    expect(downs[0]!.tick).toBe(downs[1]!.tick);
    expect(r.ticks).toBe(downs[0]!.tick);
  });
  it('hits mark strong ones and use the 1.5x damage', () => {
    const r = simulateFight(boardOf(p('fire', 1)), 2, mulberry32(1), rules); // fire beats the earth enemy
    const first = r.events.find((e) => e.type === 'hit' && e.side === 'player');
    expect(first).toMatchObject({ type: 'hit', tick: 1, from: 0, to: 0, damage: 0.75, strong: true });
    const back = r.events.find((e) => e.type === 'hit' && e.side === 'enemy');
    expect(back).toMatchObject({ damage: 0.5, strong: false });
  });
  it('an even fight lasts the full fightSeconds and the wipe counts as a win', () => {
    // level 1 enemy is water level 1; a water level 1 is an even match
    const r = simulateFight(boardOf(p('water', 1)), 1, mulberry32(1), rules);
    expect(r.ticks).toBe(rules.fight.fightSeconds / TICK_SECONDS);
    expect(r.result).toBe('win');
  });
  it('attackers prefer a target they are strong against', () => {
    // level 7 air+fire enemies; a water player is strong against fire (index 1)
    const r = simulateFight(boardOf(p('water', 8)), 7, mulberry32(5), rules);
    const hits = r.events.filter((e) => e.type === 'hit' && e.side === 'player' && e.tick === 1);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ to: 1, strong: true });
  });
  it('same seed gives the same result and events; seeds only change who is picked', () => {
    const team = boardOf(p('fire', 4), p('fire', 3), p('fire', 3));
    const a = simulateFight(team, 22, mulberry32(42), rules);
    const b = simulateFight(team, 22, mulberry32(42), rules);
    expect(b).toEqual(a);
    const outcomes = new Set<string>();
    let differed = false;
    for (let seed = 1; seed < 30; seed++) {
      const r = simulateFight(team, 22, mulberry32(seed), rules);
      outcomes.add(r.result);
      if (JSON.stringify(r.events) !== JSON.stringify(a.events)) differed = true;
      expect(r.ticks).toBeLessThanOrEqual(maxTicks);
      expect(r.events.every((e) => e.tick >= 1 && e.tick <= r.ticks)).toBe(true);
    }
    expect(differed).toBe(true);
  });
  it('never runs past fightSeconds / TICK_SECONDS ticks', () => {
    expect(maxTicks).toBe(20);
    for (const level of [1, 10, 22, 30, 31, 55]) {
      const r = simulateFight(boardOf(p('earth', 2)), level, mulberry32(level), rules);
      expect(r.ticks).toBeLessThanOrEqual(maxTicks);
    }
  });
  it('does not change the board', () => {
    const board = boardOf(p('fire', 3), p('steam', 2), p('air', 1));
    const copy = structuredClone(board);
    simulateFight(board, 7, mulberry32(3), rules);
    expect(board).toEqual(copy);
  });
  it('a down event is emitted once per fighter and only for dead ones', () => {
    const r = simulateFight(boardOf(p('fire', 5), p('earth', 5), p('water', 5)), 13, mulberry32(9), rules);
    const keys = r.events.filter((e) => e.type === 'down').map((e) => (e.type === 'down' ? `${e.side}${e.index}` : ''));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('board against board fights (the real data)', () => {
  const { start, growth } = data.board;
  const cells = (level: number): number => {
    const g = gridForFightLevel(start, growth, level);
    return g.cols * g.rows;
  };
  const total = (fight: (typeof originalFights.fights)[number]): number => fight.enemies.reduce((s, e) => s + 2 ** (e.level - 1) * fight.powerMultiplier, 0);
  const power = (level: number): number => enemyTeamFor(level, realRules).enemies.reduce((s, e) => s + e.power, 0);

  it('every fight 1..30 has one enemy per cell of the board at that level', () => {
    for (let level = 1; level <= 30; level++) expect(enemyTeamFor(level, realRules).enemies).toHaveLength(cells(level));
  });
  it('every element shows up in every fight and none has more than half the cells', () => {
    for (let level = 1; level <= 30; level++) {
      const enemies = enemyTeamFor(level, realRules).enemies;
      const counts = new Map<string, number>();
      for (const e of enemies) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
      expect(counts.size).toBe(4);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(Math.ceil(enemies.length / 2));
    }
  });
  it('total power is at least the old total and at most max(old x 1.1, one per cell)', () => {
    originalFights.fights.forEach((old) => {
      const now = power(old.level);
      expect(now).toBeGreaterThanOrEqual(total(old) - 1e-9);
      expect(now).toBeLessThanOrEqual(Math.max(total(old) * 1.1, cells(old.level)) + 1e-9);
    });
  });
  it('enemy levels stay between 1 and 10', () => {
    for (let level = 1; level <= 30; level++) for (const e of enemyTeamFor(level, realRules).enemies) expect(e.level >= 1 && e.level <= 10).toBe(true);
  });
  it('boss levels have exactly one boss, in the middle cell, with 3x power; helpers have 1x', () => {
    for (const level of [10, 20, 30]) {
      const team = enemyTeamFor(level, realRules);
      expect(team.boss).toBe(true);
      expect(team.enemies.filter((e) => e.boss)).toHaveLength(1);
      const mid = Math.floor(team.enemies.length / 2);
      expect(team.enemies[mid]!.boss).toBe(true);
      expect(team.enemies[mid]!.power).toBe(creaturePower(team.enemies[mid]!.kind, team.enemies[mid]!.level, realRules) * 3);
      team.enemies.forEach((e, i) => {
        if (i !== mid) expect(e.power).toBe(creaturePower(e.kind, e.level, realRules));
      });
    }
  });
  it('non-boss levels have no boss enemy', () => {
    for (const level of [1, 9, 11, 29]) expect(enemyTeamFor(level, realRules).enemies.some((e) => e.boss)).toBe(false);
  });
  it('endless levels keep the shape of the hand-made team they repeat', () => {
    const base = enemyTeamFor(21, realRules);
    const lap = enemyTeamFor(31, realRules);
    expect(lap.enemies).toHaveLength(25);
    expect(lap.enemies.map((e) => [e.kind, e.boss])).toEqual(base.enemies.map((e) => [e.kind, e.boss]));
    const bossLap = enemyTeamFor(40, realRules);
    expect(bossLap.boss).toBe(true);
    expect(bossLap.enemies.filter((e) => e.boss)).toHaveLength(1);
  });
  it('a full 25 board fights a 25 enemy board with matching indexes', () => {
    const b = createBoard(5, 5);
    b.cells = b.cells.map((_, i) => ({ kind: ['fire', 'water', 'earth', 'air'][i % 4]!, level: 6 }));
    const r = simulateFight(b, 14, mulberry32(7), realRules);
    expect(r.events.every((e) => (e.type === 'hit' ? e.from < 25 && e.to < 25 : e.index < 25))).toBe(true);
    expect(r.ticks).toBeLessThanOrEqual(maxTicks);
  });
});

describe('grid growth and endless levels (real data)', () => {
  it('grows at each configured fight level and keeps every piece in place', () => {
    const { start, growth } = data.board;
    let board = createBoard(start.cols, start.rows);
    board.cells[0] = { kind: 'fire', level: 2 };
    board.cells[start.cols + 1] = { kind: 'water', level: 3 };
    const before = board.cells.filter((c) => c !== null).length;
    let prev = start;
    for (const g of growth) {
      expect(gridForFightLevel(start, growth, g.atFightLevel - 1)).toEqual(prev);
      const grid = gridForFightLevel(start, growth, g.atFightLevel);
      expect(grid).toEqual({ cols: g.cols, rows: g.rows });
      const next = resizeBoard(board, grid.cols, grid.rows);
      expect(next.cols).toBe(grid.cols);
      expect(next.rows).toBe(grid.rows);
      expect(next.cells.filter((c) => c !== null)).toHaveLength(before);
      expect(next.cells[0]).toEqual({ kind: 'fire', level: 2 });
      expect(next.cells[1 * next.cols + 1]).toEqual({ kind: 'water', level: 3 });
      board = next;
      prev = grid;
    }
  });
  it('endless levels past the hand-made ones give valid enemy teams', () => {
    const last = realRules.fight.levels.length;
    for (const level of [last + 1, last + 7, last + 10, last + 27, 57, 100, 250]) {
      const t = enemyTeamFor(level, realRules);
      expect(t.enemies.length).toBeGreaterThan(0);
      expect(t.boss).toBe(level % 10 === 0);
      for (const e of t.enemies) {
        expect(e.kind in realRules.beats).toBe(true);
        expect(e.level).toBeGreaterThanOrEqual(1);
        expect(Number.isFinite(e.power)).toBe(true);
        expect(e.power).toBeGreaterThan(0);
      }
      expect(t.enemies.some((e) => e.boss)).toBe(t.boss);
    }
  });
});

describe('strength sums', () => {
  it('teamStrength adds every creature, champions and hybrids included, like simulateFight', () => {
    const b = boardOf(p('fire', 3), p('water', 1), { kind: 'air', level: 10, champion: true }, p('steam', 2));
    const champ = realRules.champion.powerMultiplier;
    const expected = 4 + 1 + 512 * champ + 2 * realRules.hybridPowerFactor;
    expect(teamStrength(b, realRules)).toBeCloseTo(expected);
    // Same numbers the fight gives each player fighter: a lone creature's hit damage is its power * 0.5 s.
    for (const piece of [p('fire', 4), { kind: 'earth', level: 10, champion: true } as Piece, p('mud', 3)]) {
      const lone = boardOf(piece);
      const hit = simulateFight(lone, 1, mulberry32(1), realRules).events.find((e) => e.type === 'hit' && e.side === 'player');
      const mult = hit && hit.type === 'hit' && hit.strong ? realRules.strengthMultiplier : 1;
      expect(hit && hit.type === 'hit' ? hit.damage / mult / TICK_SECONDS : -1).toBeCloseTo(teamStrength(lone, realRules));
    }
    expect(teamStrength(createBoard(4, 3), realRules)).toBe(0);
  });
  it('enemyStrength is the sum of the enemy team power, including bosses and endless levels', () => {
    for (const level of [1, 2, 5, 10, 20, realRules.fight.levels.length, realRules.fight.levels.length + 7]) {
      const sum = enemyTeamFor(level, realRules).enemies.reduce((s, e) => s + e.power, 0);
      expect(enemyStrength(level, realRules)).toBeCloseTo(sum);
      expect(enemyStrength(level, realRules)).toBeGreaterThan(0);
    }
  });
});

describe('fights without secret monsters', () => {
  // Recorded before the secret blast was added: the same seed must keep giving exactly the same events.
  it('give exactly the same events for the same seed as before', () => {
    const team = boardOf(p('fire', 8), p('water', 8), p('steam', 7), p('lava', 6), { kind: 'air', level: 10, champion: true });
    const digests = [7, 14, 22, 30].map((level) => {
      const r = simulateFight(team, level, mulberry32(level * 31), realRules);
      let h = 0;
      for (const ch of JSON.stringify(r.events)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
      return `${level} ${r.result} ${r.ticks} ${r.events.length} ${h}`;
    });
    expect(digests).toMatchInlineSnapshot(`
      [
        "7 win 5 82 -2044903840",
        "14 win 6 134 -1500744112",
        "22 win 15 309 1562320962",
        "30 tooWeak 17 367 2082076454",
      ]
    `);
  });
});

describe('levels 1..30 are untouched by the endless rule', () => {
  // Recorded from 0.0.037.
  const line = (level: number): string => {
    const t = enemyTeamFor(level, realRules);
    return `${level} ${t.boss} ${t.enemies.map((e) => `${e.boss ? '*' : ''}${e.kind[0]}${e.level}:${+e.power.toFixed(3)}`).join(' ')}`;
  };
  it('every level from 1 to 30', async () => {
    const all = Array.from({ length: 30 }, (_, i) => line(i + 1)).join('\n');
    await expect(all).toMatchFileSnapshot('./fixtures/enemy-teams-0.0.037-all.txt');
  });
});

/** The hand-made team a level past 30 repeats. */
const source = (level: number) => enemyTeamFor(21 + ((level - 31) % 10), realRules);
/** The source team's enemies, filled up to `size` the way bigger boards are: helpers cycle, one boss in the middle. */
const filled = (level: number, size: number) => {
  const from = source(level).enemies;
  const boss = from.find((e) => e.boss);
  const others = from.filter((e) => e !== boss);
  const out = Array.from({ length: size - (boss ? 1 : 0) }, (_, i) => others[i % others.length]!);
  if (boss) out.splice(Math.floor(size / 2), 0, boss);
  return out;
};
const clampLevel = (l: number) => Math.min(realRules.maxLevel, Math.max(1, l));
const naturalPower = (e: { kind: string; level: number; boss: boolean }) => creaturePower(e.kind, e.level, realRules) * (e.boss ? 3 : 1);

describe('enemy strength past level 30 rises smoothly', () => {
  const total = (level: number): number => enemyStrength(level, realRules);
  const isBoss = (level: number): boolean => level % 10 === 0;

  it('reads its numbers from the data', () => {
    expect(data.fights.endless).toEqual({ repeatLast: 10, growthPerLevel: 0.01, bossMultiplier: 1.5 });
  });
  it('rejects endless numbers that would break the climb', () => {
    const bad = (patch: object) => FightsFileSchema.safeParse({ ...data.fights, endless: { ...data.fights.endless, ...patch } }).success;
    expect(bad({})).toBe(true);
    for (const patch of [{ growthPerLevel: 0 }, { growthPerLevel: -0.01 }, { growthPerLevel: Infinity }, { growthPerLevel: undefined }, { bossMultiplier: 1 }, { bossMultiplier: Infinity }, { bossMultiplier: undefined }]) {
      expect(bad(patch), JSON.stringify(patch)).toBe(false);
    }
  });
  it('grows 1 percent of level 29 per level, bosses 1.5x that', () => {
    expect(total(29)).toBe(2240);
    const expected: [number, number][] = [[31, 2284.8], [39, 2464], [40, 3729.6], [74, 3248], [75, 3270.4], [99, 3808], [100, 5745.6], [101, 3852.8]];
    for (const [level, want] of expected) expect(total(level), `level ${level}`).toBeCloseTo(want, 6);
  });
  it('takes the growth and the boss multiplier from the rules', () => {
    const other: FightRules = { ...realRules, fight: { ...realRules.fight, endless: { repeatLast: 10, growthPerLevel: 0.5, bossMultiplier: 4 } } };
    expect(enemyStrength(31, other)).toBeCloseTo(2240 * 2, 6);
    expect(enemyStrength(40, other)).toBeCloseTo(2240 * 6.5 * 4, 6);
  });
  it('every normal level from 31 to 300 is stronger than the normal level before it', () => {
    let previous = total(29);
    for (let level = 31; level <= 300; level++) {
      if (isBoss(level)) continue;
      expect(total(level), `level ${level}`).toBeGreaterThan(previous);
      previous = total(level);
    }
  });
  it('every endless boss is stronger than both neighbours', () => {
    // From 40: the hand-made level 30 boss is already weaker than level 29, and levels 1..30 do not change.
    for (let level = 40; level <= 2000; level += 10) {
      expect(total(level), `level ${level} vs ${level - 1}`).toBeGreaterThan(total(level - 1));
      expect(total(level), `level ${level} vs ${level + 1}`).toBeGreaterThan(total(level + 1));
    }
  });
  it('shifts the whole team by one level step, the closest one, then scales every power by one factor', () => {
    for (let level = 31; level <= 300; level++) {
      const team = enemyTeamFor(level, realRules).enemies;
      const from = filled(level, team.length);
      const factor = team[0]!.power / naturalPower(team[0]!);
      for (const e of team) expect(e.power / naturalPower(e)).toBeCloseTo(factor, 9);
      const shifted = (d: number) => from.map((e) => ({ ...e, level: clampLevel(e.level + d) }));
      const miss = (d: number) => Math.abs(shifted(d).reduce((s, e) => s + naturalPower(e), 0) - total(level));
      const shifts = Array.from({ length: 2 * realRules.maxLevel - 1 }, (_, i) => i - realRules.maxLevel + 1);
      const best = Math.min(...shifts.map(miss));
      const fits = shifts.filter((d) => miss(d) <= best + 1e-6 && shifted(d).every((e, i) => e.level === team[i]!.level));
      expect(fits.length, `level ${level}`).toBeGreaterThan(0);
    }
  });
  it('every level up to 2000 has one enemy per cell, levels 1..10, finite positive power and at most one boss', () => {
    for (let level = 31; level <= 2000; level++) {
      const team = enemyTeamFor(level, realRules);
      const g = gridForFightLevel(data.board.start, data.board.growth, level);
      expect(team.enemies).toHaveLength(g.cols * g.rows);
      expect(team.boss).toBe(isBoss(level));
      expect(team.enemies.filter((e) => e.boss)).toHaveLength(isBoss(level) ? 1 : 0);
      expect(team.enemies.every((e) => Number.isInteger(e.level) && e.level >= 1 && e.level <= 10 && Number.isFinite(e.power) && e.power > 0)).toBe(true);
    }
  });
});

describe('6x6 from level 75 and 7x7 from level 100', () => {
  const size = (level: number): number => enemyTeamFor(level, realRules).enemies.length;

  it('has one enemy per cell', () => {
    expect([74, 75, 80, 99, 100, 101, 250].map(size)).toEqual([25, 36, 36, 36, 49, 49, 49]);
    for (let level = 1; level <= 130; level++) {
      const g = gridForFightLevel(data.board.start, data.board.growth, level);
      expect(size(level)).toBe(g.cols * g.rows);
    }
  });
  it('fills a plain fight by cycling through its own enemies in order', () => {
    for (const level of [75, 99, 101]) {
      const team = enemyTeamFor(level, realRules);
      expect(team.boss).toBe(false);
      expect(team.enemies.map((e) => [e.kind, e.boss])).toEqual(filled(level, team.enemies.length).map((e) => [e.kind, false]));
    }
  });
  it('a boss fight keeps exactly one boss, in the middle of the bigger team, and cycles only the helpers', () => {
    for (const level of [80, 90, 100, 110]) {
      const team = enemyTeamFor(level, realRules);
      const mid = Math.floor(team.enemies.length / 2);
      expect(team.boss).toBe(true);
      expect(team.enemies.filter((e) => e.boss)).toHaveLength(1);
      expect(team.enemies[mid]!.boss).toBe(true);
      expect(team.enemies.map((e) => [e.kind, e.boss])).toEqual(filled(level, team.enemies.length).map((e) => [e.kind, e.boss]));
    }
  });
  it('takes the grid from the rules, not from a fixed size', () => {
    const small: FightRules = { ...realRules, grid: { start: { cols: 5, rows: 5 }, growth: [{ atFightLevel: 40, cols: 6, rows: 5 }] } };
    expect(enemyTeamFor(39, small).enemies).toHaveLength(25);
    expect(enemyTeamFor(40, small).enemies).toHaveLength(30);
  });
  it('a full 49 board fights 49 enemies inside the time budget', () => {
    const b = createBoard(7, 7);
    b.cells = b.cells.map((_, i) => ({ kind: ['fire', 'water', 'earth', 'air'][i % 4]!, level: 8 }));
    const r = simulateFight(b, 100, mulberry32(7), realRules);
    expect(r.events.every((e) => (e.type === 'hit' ? e.from < 49 && e.to < 49 : e.index < 49))).toBe(true);
    expect(r.events.some((e) => e.type === 'hit' && e.side === 'enemy' && e.from === 48)).toBe(true);
    expect(r.ticks).toBeLessThanOrEqual(maxTicks);
  });
});

describe('the opening stomp', () => {
  const board = boardOf(p('fire', 3), p('water', 2), p('steam', 1));
  const run = (stomp?: number, level = 12) => simulateFight(board, level, mulberry32(7), inGame, false, stomp);

  it('takes exactly its share of every enemy\'s full health', () => {
    const enemies = enemyTeamFor(12, inGame).enemies;
    expect(run(0.15).stomp).toEqual(enemies.map((e) => e.power * inGame.fight.fightSeconds * 0.15));
  });
  it('without it the result is exactly as before, with no stomp key', () => {
    expect(run(0)).toEqual(run());
    expect('stomp' in run()).toBe(false);
  });
  it('never beats an enemy by itself, and the hits still do the rest', () => {
    const lone = simulateFight(boardOf(p('fire', 1)), 30, mulberry32(3), inGame, false, 0.15);
    const enemies = enemyTeamFor(30, inGame).enemies;
    lone.stomp!.forEach((damage, i) => expect(damage).toBeLessThan(enemies[i]!.power * inGame.fight.fightSeconds));
    expect(lone.events.filter((e) => e.type === 'down' && e.side === 'enemy' && e.tick === 0)).toEqual([]);
  });
  it('makes an enemy fall no later, and is deterministic', () => {
    expect(run(0.15)).toEqual(run(0.15));
    const downs = (r: ReturnType<typeof run>) => r.events.filter((e) => e.type === 'down' && e.side === 'enemy').length;
    const strong = boardOf(p('fire', 10), p('water', 10), p('earth', 10), p('air', 10));
    const [plain, stomped] = [simulateFight(strong, 12, mulberry32(7), inGame), simulateFight(strong, 12, mulberry32(7), inGame, false, 0.15)];
    expect(downs(stomped)).toBeGreaterThanOrEqual(downs(plain));
    expect(stomped.ticks).toBeLessThanOrEqual(plain.ticks);
  });
});
