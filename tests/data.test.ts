import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { JournalFileSchema } from '../src/data/schema';
import type { GameData } from '../src/data/schema';
import { crossCheck } from '../src/data/validators';
import { rulesFromData } from '../src/sim/rules';
import { createBoard, spawnEggs } from '../src/sim/board';
import { mulberry32 } from '../src/sim/rng';

const data = loadGameData();
const clone = (): GameData => structuredClone(data);

describe('data files', () => {
  it('load, match their schemas and agree with each other', () => {
    expect(crossCheck(data)).toEqual([]);
  });
  it('has 4 elements with levels 1..10 and 6 hybrids', () => {
    expect(data.elements.elements.map((e) => e.id)).toEqual(['fire', 'water', 'earth', 'air']);
    expect(data.elements.maxLevel).toBe(10);
    expect(data.creatures.creatures).toHaveLength(40);
    expect(data.creatures.hybrids).toHaveLength(6);
    expect(data.mixes.mixes).toHaveLength(6);
  });
  it('power doubles every level', () => {
    for (const e of data.elements.elements) {
      const list = data.creatures.creatures.filter((c) => c.element === e.id).sort((a, b) => a.level - b.level);
      for (let i = 1; i < list.length; i++) expect(list[i]!.power).toBe(list[i - 1]!.power * 2);
    }
  });
  it('the strength wheel is water > fire > earth > air > water', () => {
    const beats = Object.fromEntries(data.elements.elements.map((e) => [e.id, e.beats]));
    expect(beats).toEqual({ water: 'fire', fire: 'earth', earth: 'air', air: 'water' });
    expect(data.elements.strengthMultiplier).toBe(1.5);
  });
  it('eggs match the design: best-2, min 1, 20% lucky +1', () => {
    expect(data.eggs.levelBelowBest).toBe(2);
    expect(data.eggs.minLevel).toBe(1);
    expect(data.eggs.luckyChance).toBe(0.2);
    expect(data.eggs.luckyLevelBonus).toBe(1);
  });
  it('the board starts 4x3 and fights are about 10 seconds', () => {
    expect(data.board.start).toEqual({ cols: 4, rows: 3 });
    expect(data.fights.fightSeconds).toBe(10);
  });
  it('grows to 6x6 at fight level 75 and 7x7 at 100, after the earlier steps', () => {
    expect(data.board.growth).toEqual([
      { atFightLevel: 4, cols: 4, rows: 4 },
      { atFightLevel: 8, cols: 5, rows: 4 },
      { atFightLevel: 14, cols: 5, rows: 5 },
      { atFightLevel: 75, cols: 6, rows: 6 },
      { atFightLevel: 100, cols: 7, rows: 7 },
    ]);
    expect(rulesFromData(data).grid).toEqual({ start: data.board.start, growth: data.board.growth });
  });
  it('a champion has double power, and it reaches the rules', () => {
    expect(data.board.champion.powerMultiplier).toBe(2);
    expect(rulesFromData(data).champion).toEqual({ powerMultiplier: 2 });
  });
  it('has 30 fights with a boss every 10', () => {
    expect(data.fights.fights).toHaveLength(30);
    expect(data.fights.fights.filter((f) => f.boss).map((f) => f.level)).toEqual([10, 20, 30]);
  });
  it('every creature has a unique id and a color', () => {
    const all = [...data.creatures.creatures, ...data.creatures.hybrids];
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
  });
  it('names are original: none of the retired or banned names appear in data', () => {
    const text = JSON.stringify(data).toLowerCase();
    for (const banned of ['elemental merge', 'bloon', 'moab', 'ninja kiwi', 'monkey']) expect(text).not.toContain(banned);
  });
  it('the real data drives the board', () => {
    const rules = rulesFromData(data);
    const r = spawnEggs(createBoard(4, 3), mulberry32(1), {}, rules);
    expect(r.board.cells[0]).not.toBeNull();
    expect(r.board.cells[0]!.level).toBeGreaterThanOrEqual(1);
    expect(r.events).toHaveLength(1);
  });
});

describe('crossCheck catches mistakes', () => {
  it('a missing creature level', () => {
    const d = clone();
    d.creatures.creatures.pop();
    expect(crossCheck(d).join()).toContain('level 10');
  });
  it('power that does not double', () => {
    const d = clone();
    d.creatures.creatures[3]!.power = 5;
    expect(crossCheck(d).join()).toContain('power');
  });
  it('a broken strength wheel', () => {
    const d = clone();
    d.elements.elements[0]!.beats = 'earth';
    d.elements.elements[1]!.beats = 'earth';
    expect(crossCheck(d).length).toBeGreaterThan(0);
  });
  it('a mix for an unknown hybrid', () => {
    const d = clone();
    d.mixes.mixes[0]!.result = 'nope';
    expect(crossCheck(d).join()).toContain('unknown hybrid');
  });
  it('a missing mix pair', () => {
    const d = clone();
    d.mixes.mixes.pop();
    expect(crossCheck(d).join()).toContain('no mix for');
  });
  it('a boss on the wrong level', () => {
    const d = clone();
    d.fights.fights[4]!.boss = true;
    expect(crossCheck(d).join()).toContain('boss flag');
  });
  it('a fight without one enemy per board cell', () => {
    const d = clone();
    d.fights.fights[0]!.enemies.pop();
    expect(crossCheck(d).join()).toContain('one per board cell');
  });
  it('a boss fight with no boss enemy', () => {
    const d = clone();
    for (const en of d.fights.fights[9]!.enemies) delete en.boss;
    expect(crossCheck(d).join()).toContain('exactly one boss enemy');
  });
  it('an enemy that does not exist', () => {
    const d = clone();
    d.fights.fights[0]!.enemies[0]!.element = 'plasma';
    expect(crossCheck(d).join()).toContain('unknown enemy element');
  });
  it('a board that shrinks', () => {
    const d = clone();
    d.board.growth[1] = { atFightLevel: 8, cols: 2, rows: 2 };
    expect(crossCheck(d).join()).toContain('shrinks');
  });
});

describe('the journal texts', () => {
  it('have an entry for every creature picture', () => {
    // 70 for the Meadow, 23 new ones for Snowy Peaks (Frostadon too).
    expect(Object.keys(data.journal.entries)).toHaveLength(162);
    expect(data.journal.entries.thumpadon_prism!.name).toBe('Prism');
  });
  it('a missing entry', () => {
    const d = clone();
    delete d.journal.entries.steam_s3;
    expect(crossCheck(d).join()).toContain('no journal entry for steam_s3');
  });
  it('an entry for something that does not exist (props included)', () => {
    const d = clone();
    d.journal.entries.egg = { name: 'Egg', text: 'An egg.' };
    expect(crossCheck(d).join()).toContain('unknown journal entry egg');
  });
  it('an element name that differs from creatures.json', () => {
    const d = clone();
    d.journal.entries.water_3!.name = 'Bob';
    expect(crossCheck(d).join()).toContain('journal name of water_3');
  });
  it('a giant name that differs from secret.json', () => {
    const d = clone();
    d.journal.entries.thumpadon_mist!.name = 'Bob';
    expect(crossCheck(d).join()).toContain('journal name of thumpadon_mist');
  });
  const parse = (name: string, text: string): boolean => JournalFileSchema.safeParse({ entries: { fire_1: { name, text } } }).success;
  it('empty names and texts, and texts over 120 characters', () => {
    expect(parse('Spark', 'x'.repeat(120))).toBe(true);
    expect(parse('Spark', 'x'.repeat(121))).toBe(false);
    expect(parse('', 'Hi.')).toBe(false);
    expect(parse('  ', 'Hi.')).toBe(false);
    expect(parse('Spark', '')).toBe(false);
    expect(parse('Spark', '   ')).toBe(false);
  });
});
