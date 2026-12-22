import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { SecretFileSchema, type GameData } from '../src/data/schema';
import { crossCheck } from '../src/data/validators';
import { createBoard, type Board, type Piece } from '../src/sim/board';
import { TICK_SECONDS, creaturePower, enemyStrength, enemyTeamFor, giantBossKind, giantsUnlocked, isGiantBossLevel, nextGiantBossLevel, simulateFight, type FightEvent } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { fightCoins, rulesFromData } from '../src/sim/rules';
import { giantBossLayout } from '../src/render/feel';
import { mapNodes } from '../src/render/map';
import { giantBossTest } from '../src/save/debug';
import { defaultSave } from '../src/save/types';
import { allMonsterDefs } from '../src/render/anim/monsterDefs';

const data = loadGameData();
const rules = rulesFromData(data);
const secret = data.secret;
const clone = (): GameData => structuredClone(data);
const TURNS = ['thumpadon', 'thumpadon_tidal', 'thumpadon_storm', 'thumpadon_grove', 'thumpadon_mist', 'thumpadon_prism'];

/** What a normal (non-boss) endless level has there, worked out from the fight data. */
function normalPower(level: number): number {
  const fights = data.fights.fights;
  let anchor = fights.length - 1;
  while (fights[anchor]!.boss) anchor--;
  const total = enemyStrength(anchor + 1, rules);
  return total * (1 + data.fights.endless.growthPerLevel * (level - (anchor + 1)));
}

const boardOf = (n: number, piece: Piece): Board => ({ ...createBoard(n, 1), cells: Array.from({ length: n }, () => ({ ...piece })) });

describe('giant boss data', () => {
  it('holds the numbers', () => {
    expect(secret.bosses).toEqual({ every: 10, from: 40, strength: 3, coins: 3 });
    expect(rules.secret?.bosses).toEqual(secret.bosses);
  });
  it.each([
    ['every', 0],
    ['every', 2.5],
    ['from', -1],
    ['from', 50.5],
    ['strength', 0],
    ['strength', Infinity],
    ['coins', 0],
    ['coins', 1.5],
  ])('rejects %s = %s', (key, value) => {
    const bad = structuredClone(secret) as unknown as { bosses: Record<string, number> };
    bad.bosses[key as string] = value as number;
    expect(SecretFileSchema.safeParse(bad).success).toBe(false);
  });
  it('rejects giant bosses that start inside the hand-made levels', () => {
    const d = clone();
    d.secret.bosses.from = d.fights.fights.length;
    expect(crossCheck(d).join()).toContain('giant bosses');
    d.secret.bosses.from = d.fights.fights.length + 1;
    expect(crossCheck(d)).toEqual([]);
  });
});

describe('which levels', () => {
  it('every 10th level from 40', () => {
    for (let l = 1; l <= 300; l++) expect(isGiantBossLevel(l, rules)).toBe(l >= 40 && l % 10 === 0);
  });
  it('the next one is strictly after the level given', () => {
    expect([1, 30, 39, 40, 41, 50, 199].map((l) => nextGiantBossLevel(l, rules))).toEqual([40, 40, 40, 50, 50, 60, 200]);
  });
  it('the forms take turns in data order, then the finale', () => {
    expect([40, 50, 60, 70, 80, 90, 100, 110].map((l) => giantBossKind(l, rules))).toEqual([...TURNS, 'thumpadon', 'thumpadon_tidal']);
  });
  it('knows when the secret is unlocked', () => {
    expect(giantsUnlocked([], rules)).toBe(false);
    expect(giantsUnlocked(['fire:10', 'thumpadon_tidal:10'], rules)).toBe(false);
    expect(giantsUnlocked(new Set(['thumpadon:10']), rules)).toBe(true);
  });
});

describe('not unlocked', () => {
  it('every level 1..300 is exactly as without giants', () => {
    const plain = { ...rules, secret: { ...secret, bosses: { ...secret.bosses, from: 100000 } } };
    for (let l = 1; l <= 300; l++) {
      const without = JSON.stringify(enemyTeamFor(l, plain, true));
      expect(JSON.stringify(enemyTeamFor(l, rules))).toBe(without);
      expect(JSON.stringify(enemyTeamFor(l, rules, false))).toBe(without);
      expect(enemyStrength(l, rules)).toBe(enemyStrength(l, plain, true));
    }
  });
  it('fights the ordinary team', () => {
    const board = boardOf(6, { kind: 'water', level: 10 });
    const a = simulateFight(board, 50, mulberry32(3), rules);
    const b = simulateFight(board, 50, mulberry32(3), rules, false);
    expect(a).toEqual(b);
    expect(a.events.some((e) => e.type === 'hit' && e.to > 0 && e.side === 'player')).toBe(true);
  });
  it('unlocked changes only the giant levels', () => {
    for (let l = 1; l <= 300; l++) if (!isGiantBossLevel(l, rules)) expect(enemyTeamFor(l, rules, true)).toEqual(enemyTeamFor(l, rules));
  });
});

describe('the giant boss team', () => {
  it.each([25, 30, 39, 41, 75])('level %i is an ordinary fight', (l) => {
    expect(enemyTeamFor(l, rules, true).giant).toBeUndefined();
    expect(enemyTeamFor(l, rules, true).enemies.length).toBeGreaterThan(1);
  });
  it.each([40, 50, 60, 70, 80, 90, 100, 200])('level %i is one wild giant alone at three times a normal level', (l) => {
    const team = enemyTeamFor(l, rules, true);
    expect(team.boss).toBe(true);
    expect(team.giant).toBe(true);
    expect(team.enemies).toHaveLength(1);
    const giant = team.enemies[0]!;
    expect(giant).toMatchObject({ kind: giantBossKind(l, rules), level: secret.level, boss: true });
    expect(giant.power).toBeCloseTo(3 * normalPower(l));
    expect(enemyStrength(l, rules, true)).toBeCloseTo(3 * normalPower(l));
  });
  it('does not use the boss multiplier, even on every-10th levels', () => {
    expect(enemyStrength(100, rules, true)).toBeCloseTo(3 * normalPower(100));
    expect(enemyStrength(100, rules, true)).not.toBeCloseTo(enemyStrength(100, rules));
  });
  it('wears an honest Mega level: from his power, rounded and clamped, omitted at 0', () => {
    let clampedLow = false;
    let clampedHigh = false;
    const last = new Map<string, number>();
    for (let l = 40; l <= 1000; l += 10) {
      const g = enemyTeamFor(l, rules, true).enemies[0]!;
      const raw = Math.round((g.power / creaturePower(g.kind, g.level, rules) - 1) / secret.mega.powerPerLevel);
      const mega = g.mega ?? 0;
      expect(mega).toBe(Math.min(secret.mega.max, Math.max(0, raw)));
      if (mega === 0) expect('mega' in g).toBe(false);
      expect(mega).toBeGreaterThanOrEqual(last.get(g.kind) ?? 0);
      last.set(g.kind, mega);
      clampedLow ||= raw < 0;
      clampedHigh ||= raw > secret.mega.max;
    }
    expect(clampedHigh).toBe(true);
    const weak = { ...rules, secret: { ...secret, bosses: { ...secret.bosses, strength: 0.1 } } };
    expect('mega' in enemyTeamFor(50, weak, true).enemies[0]!).toBe(false);
    expect(clampedLow).toBe(false);
  });
});

describe('the fight', () => {
  it('his blast hits every one of them, his power shared', () => {
    const board = boardOf(5, { kind: 'fire', level: 10, champion: true });
    const { events } = simulateFight(board, 50, mulberry32(1), rules, true);
    const hits = events.filter((e): e is Extract<FightEvent, { type: 'hit' }> => e.type === 'hit' && e.side === 'enemy' && e.tick === 1);
    expect(hits.map((h) => h.to)).toEqual([0, 1, 2, 3, 4]);
    for (const h of hits) {
      expect(h.damage).toBeCloseTo((enemyStrength(50, rules, true) * TICK_SECONDS) / 5);
      expect(h.strong).toBe(false);
    }
  });
  it('a strong team wins and a weak one does not', () => {
    const strong = simulateFight(boardOf(36, { kind: 'water', level: 10, champion: true }), 50, mulberry32(1), rules, true);
    expect(strong.result).toBe('win');
    expect(strong.events.filter((e) => e.type === 'down' && e.side === 'enemy')).toEqual([expect.objectContaining({ index: 0 })]);
    const weak = simulateFight(boardOf(3, { kind: 'water', level: 2 }), 50, mulberry32(1), rules, true);
    expect(weak.result).toBe('tooWeak');
    expect(weak.events.filter((e) => e.type === 'down' && e.side === 'player')).toHaveLength(3);
  });
});

describe('coins', () => {
  it('a win pays three times a normal boss win; a loss pays the usual', () => {
    for (const l of [40, 50, 200]) expect(fightCoins('win', l, true, rules, true)).toBe(3 * fightCoins('win', l, true, rules));
    expect(fightCoins('tooWeak', 50, true, rules, true)).toBe(rules.coins.fightLoss);
    expect(fightCoins('win', 50, true, rules)).toBe(315);
  });
});

describe('the map', () => {
  it('marks giant levels only when unlocked', () => {
    const plain = mapNodes(70);
    expect(plain.some((n) => n.giant)).toBe(false);
    expect(plain.find((n) => n.level === 75)!.boss).toBe(false);
    expect(plain.find((n) => n.level === 80)!.boss).toBe(true);
    const open = mapNodes(70, undefined, (l) => isGiantBossLevel(l, rules));
    expect(open.filter((n) => n.giant).map((n) => n.level)).toEqual([70, 80]);
    expect(open.find((n) => n.level === 80)).toMatchObject({ boss: true, giant: true, size: plain.find((n) => n.level === 70)!.size });
    expect(open.map((n) => [n.x, n.y])).toEqual(plain.map((n) => [n.x, n.y]));
  });
});

describe('grown-up tool', () => {
  it('goes to the next giant boss level and counts Thumpadon as found', () => {
    const save = { ...defaultSave(), fightLevel: 3, coins: 7 };
    const a = giantBossTest(save, data);
    expect(a.fightLevel).toBe(40);
    expect(a.found).toContain('thumpadon:10');
    expect(a.coins).toBe(7);
    const b = giantBossTest(a, data);
    expect(b.fightLevel).toBe(50);
    expect(b.found.filter((k) => k === 'thumpadon:10')).toHaveLength(1);
    expect(save.fightLevel).toBe(3);
  });
});

describe('where he stands', () => {
  it.each([1600, 2133, 2600])('huge, whole and on the enemy side in a world %i wide', (w) => {
    for (const def of allMonsterDefs()) {
      const { bodyHeight, bodyWidth, bodyLeft } = def.anchors;
      const l = giantBossLayout(w, bodyHeight, bodyWidth, bodyLeft);
      expect(l.height).toBeCloseTo(bodyHeight * l.scale);
      expect(l.height).toBeGreaterThanOrEqual(0.54 * 1200);
      expect(l.height).toBeLessThanOrEqual(0.61 * 1200);
      // Facing left: his tail reaches bodyLeft to the right of his feet.
      expect(l.feetX + bodyLeft * l.scale).toBeLessThanOrEqual(w - 20);
      expect(l.feetX - (bodyWidth - bodyLeft) * l.scale).toBeGreaterThanOrEqual(w / 2);
      expect(l.feetY).toBeLessThanOrEqual(1180);
      // Room for the bar (and a crown) under the banner and the skip button.
      expect(l.feetY - l.height).toBeGreaterThanOrEqual(390);
      expect(l.centerX).toBeCloseTo(l.feetX + (bodyLeft - bodyWidth / 2) * l.scale);
      expect(l.centerY).toBeLessThan(l.feetY - l.height * 0.3);
      expect(l.centerY).toBeGreaterThan(l.feetY - l.height);
    }
  });
});
