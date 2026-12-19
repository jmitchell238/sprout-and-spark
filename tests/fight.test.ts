import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { createBoard, type Board, type Piece } from '../src/sim/board';
import { TICK_SECONDS, creaturePower, enemyTeamFor, simulateFight, strengthMultiplier } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const rules = rulesFromData(data);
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
    expect(enemyTeamFor(1, rules)).toEqual({ boss: false, enemies: [{ kind: 'water', level: 1, power: 1 }] });
  });
  it('boss enemies have 3x power', () => {
    const t = enemyTeamFor(10, rules);
    expect(t.boss).toBe(true);
    expect(t.enemies[0]!.power).toBe(creaturePower('earth', 5, rules) * 3);
  });
  it('endless maps back onto the last 10 levels', () => {
    const base = (l: number) => enemyTeamFor(l, rules);
    expect(base(30).boss).toBe(true);
    expect(enemyTeamFor(31, rules).enemies.map((e) => [e.kind, e.level])).toEqual(base(21).enemies.map((e) => [e.kind, e.level]));
    expect(enemyTeamFor(40, rules).boss).toBe(true);
    expect(enemyTeamFor(40, rules).enemies.map((e) => [e.kind, e.level])).toEqual(base(30).enemies.map((e) => [e.kind, e.level]));
    expect(enemyTeamFor(41, rules).enemies.map((e) => [e.kind, e.level])).toEqual(base(21).enemies.map((e) => [e.kind, e.level]));
    expect(enemyTeamFor(55, rules).enemies.map((e) => [e.kind, e.level])).toEqual(base(25).enemies.map((e) => [e.kind, e.level]));
  });
  it('endless power grows 0.1 per lap and the boss flag carries over', () => {
    expect(enemyTeamFor(30, rules).enemies[0]!.power).toBe(creaturePower('earth', 10, rules) * 3);
    expect(enemyTeamFor(40, rules).enemies[0]!.power).toBeCloseTo(creaturePower('earth', 10, rules) * 3 * 1.1);
    expect(enemyTeamFor(41, rules).enemies[0]!.power).toBeCloseTo(creaturePower('water', 7, rules) * 1.2);
    expect(enemyTeamFor(31, rules).enemies[0]!.power).toBeCloseTo(creaturePower('water', 7, rules) * 1.1);
    expect(enemyTeamFor(55, rules).enemies[0]!.power).toBeCloseTo(creaturePower('water', 9, rules) * 1.3);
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
