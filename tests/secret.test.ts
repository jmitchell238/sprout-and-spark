import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import type { GameData } from '../src/data/schema';
import { crossCheck } from '../src/data/validators';
import {
  canTap,
  creaturesMade,
  dragMerge,
  findMatch,
  findMix,
  isSecret,
  rescueBoard,
  secretResult,
  sellPrice,
  tapMerge,
  type Board,
  type Cell,
  type Piece,
} from '../src/sim/board';
import { rulesFromData, type FightRules } from '../src/sim/rules';
import { planAnimation } from '../src/render/feel';
import { TICK_SECONDS, creaturePower, simulateFight, teamStrength, type FightEvent } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { monsterDef } from '../src/render/anim/monsterDefs';
import { entranceTimeline, secretSpriteFit } from '../src/render/entranceTimeline';

const data = loadGameData();
const rules = rulesFromData(data);
const clone = (): GameData => structuredClone(data);

const champ = (kind: string): Piece => ({ kind, level: 10, champion: true });
const monster = (kind: string): Piece => ({ kind, level: 10 });
const row = (...cells: Cell[]): Board => ({ cols: cells.length, rows: 1, cells });

const OTHER_FORMS: [string, string, string][] = [
  ['water', 'rain_cloud', 'thumpadon_tidal'],
  ['air', 'lightning', 'thumpadon_storm'],
  ['earth', 'mud', 'thumpadon_grove'],
  ['steam', 'dust_bunny', 'thumpadon_mist'],
];
const FORMS = ['thumpadon', ...OTHER_FORMS.map((f) => f[2])];

/** Nothing happens: no events and the very same board, whether or not the secret is unlocked. */
function expectNothing(a: Cell, b: Cell): void {
  const board = row(a, b);
  for (const unlocked of [false, true]) {
    for (const [from, to] of [[0, 1], [1, 0]] as const) {
      const r = dragMerge(board, from, to, rules, unlocked);
      expect(r.events).toEqual([]);
      expect(r.board).toBe(board);
    }
  }
}

describe('secret data', () => {
  it('holds the five forms, the finale and the numbers, and they reach the rules', () => {
    expect(data.secret).toMatchObject({ level: 10, unlock: 'thumpadon', power: 4000, finalePower: 10000, sell: 1500, finaleSell: 4000 });
    expect(data.secret.forms.map((f) => f.id)).toEqual(FORMS);
    expect(data.secret.finale.id).toBe('thumpadon_prism');
    expect(rules.secret).toEqual(data.secret);
  });
  it('isSecret knows the forms and the finale only', () => {
    for (const id of [...FORMS, 'thumpadon_prism']) expect(isSecret(id, rules)).toBe(true);
    for (const id of ['fire', 'lava', 'nope']) expect(isSecret(id, rules)).toBe(false);
    expect(isSecret('thumpadon', { ...rules, secret: undefined })).toBe(false);
  });
});

describe('crossCheck on secret data', () => {
  it('an id already used by a creature, or used twice', () => {
    const d = clone();
    d.secret.forms[1]!.id = 'steam';
    expect(crossCheck(d).join()).toContain('duplicate creature id steam');
    const e = clone();
    e.secret.finale.id = 'thumpadon_mist';
    expect(crossCheck(e).join()).toContain('duplicate creature id thumpadon_mist');
  });
  it('an unknown parent', () => {
    const d = clone();
    d.secret.forms[0]!.a = 'plasma';
    expect(crossCheck(d).join()).toContain('unknown parent plasma');
  });
  it('the same pair twice', () => {
    const d = clone();
    d.secret.forms[1]!.a = 'lava';
    d.secret.forms[1]!.b = 'fire';
    expect(crossCheck(d).join()).toContain('secret pair fire+lava listed twice');
  });
  it('a champion kind used twice', () => {
    const d = clone();
    d.secret.forms[1]!.a = 'fire';
    expect(crossCheck(d).join()).toContain('champion fire is used twice');
  });
  it('an unlock that is not a form', () => {
    const d = clone();
    d.secret.unlock = 'thumpadon_prism';
    expect(crossCheck(d).join()).toContain('unlock thumpadon_prism is not a form');
  });
});

describe('two champions make a secret monster', () => {
  it('fire + lava makes Thumpadon at the target, in both orders, even while locked', () => {
    for (const [a, b] of [['fire', 'lava'], ['lava', 'fire']] as const) {
      const r = dragMerge(row(champ(a), null, champ(b)), 0, 2, rules);
      expect(r.board.cells).toEqual([null, null, { kind: 'thumpadon', level: 10 }]);
      expect(r.events).toEqual([{ type: 'secret', from: 0, to: 2, a, b, kind: 'thumpadon', level: 10 }]);
    }
  });
  it('the other pairs do nothing while locked and make their form once unlocked', () => {
    for (const [a, b, form] of OTHER_FORMS) {
      for (const [x, y] of [[a, b], [b, a]] as const) {
        const board = row(champ(x), champ(y));
        const locked = dragMerge(board, 0, 1, rules);
        expect(locked.events).toEqual([]);
        expect(locked.board).toBe(board);
        expect(secretResult(champ(x), champ(y), rules, false)).toBeNull();
        const open = dragMerge(board, 0, 1, rules, true);
        expect(open.board.cells).toEqual([null, { kind: form, level: 10 }]);
      }
    }
  });
  it('any two different forms make the finale, only once unlocked', () => {
    for (const a of FORMS) {
      for (const b of FORMS) {
        if (a === b) continue;
        expect(secretResult(monster(a), monster(b), rules, false)).toBeNull();
        const r = dragMerge(row(monster(a), monster(b)), 0, 1, rules, true);
        expect(r.board.cells).toEqual([null, { kind: 'thumpadon_prism', level: 10 }]);
        expect(r.events).toEqual([{ type: 'secret', from: 0, to: 1, a, b, kind: 'thumpadon_prism', level: 10 }]);
      }
    }
  });
  it('two identical secret monsters stay as they are', () => {
    for (const id of [...FORMS, 'thumpadon_prism']) expectNothing(monster(id), monster(id));
  });
  it('the finale combines with nothing', () => {
    for (const other of [monster('thumpadon'), champ('fire'), champ('lava'), monster('fire')]) expectNothing(monster('thumpadon_prism'), other);
  });
  it('one parent that is not a champion does nothing', () => {
    expectNothing(champ('fire'), monster('lava'));
    expectNothing(monster('fire'), champ('lava'));
    expectNothing(monster('fire'), monster('lava'));
    expectNothing(champ('fire'), monster('thumpadon'));
  });
  it('unlisted champion pairs do nothing', () => {
    expectNothing(champ('fire'), champ('water'));
    expectNothing(champ('fire'), champ('fire'));
  });
  it('a board without secret rules behaves as before', () => {
    const plain: FightRules = { ...rules, secret: undefined };
    const board = row(champ('fire'), champ('lava'));
    expect(dragMerge(board, 0, 1, plain, true)).toEqual({ board, events: [] });
    expect(secretResult(champ('fire'), champ('lava'), plain, true)).toBeNull();
    expect(dragMerge(row(monster('fire'), monster('fire')), 0, 1, plain).board.cells).toEqual([null, champ('fire')]);
  });
});

describe('a tap never makes a secret monster', () => {
  it('tapMerge, canTap, findMatch and findMix leave champion and secret pairs alone', () => {
    const pairs: [Cell, Cell][] = [
      [champ('fire'), champ('lava')],
      [champ('fire'), champ('fire')],
      [monster('thumpadon'), monster('thumpadon_tidal')],
      [monster('thumpadon'), monster('thumpadon')],
    ];
    for (const [a, b] of pairs) {
      const board = row(a, b);
      for (const i of [0, 1]) {
        expect(findMatch(board, i, rules)).toBeNull();
        expect(findMix(board, i, rules)).toBeNull();
        expect(canTap(board, i, rules)).toBe(false);
        expect(tapMerge(board, i, rules)).toEqual({ board, events: [] });
      }
    }
  });
});

describe('rescueBoard and secret monsters', () => {
  // A secret level of 1 makes the monster the lowest creature, so only the guard keeps the rescue away from it.
  const low: FightRules = { ...rules, secret: { ...rules.secret!, level: 1 } };
  const little: Piece = { kind: 'thumpadon', level: 1 };

  it('never chooses a secret: the other creature is the one changed', () => {
    const board = row(little, { kind: 'fire', level: 2 }, { kind: 'water', level: 3 });
    const r = rescueBoard(board, low);
    expect(r.board.cells).toEqual([little, { kind: 'water', level: 3 }, { kind: 'water', level: 3 }]);
  });
  it('never copies a secret: with nothing else to copy the lone creature is cleared', () => {
    const board = row(little, { kind: 'fire', level: 2 }, champ('water'));
    const r = rescueBoard(board, low);
    expect(r.board.cells).toEqual([little, null, champ('water')]);
    expect(r.events).toEqual([{ type: 'rescue', index: 1, kind: 'fire', level: 2, cleared: true }]);
  });
  it('a full board of champions and secrets is left alone', () => {
    const board = row(monster('thumpadon'), monster('thumpadon'), champ('water'));
    expect(rescueBoard(board, rules)).toEqual({ board, events: [] });
  });
});

describe('selling, the book and animation', () => {
  it('a form sells for 1500 and the finale for 4000', () => {
    for (const id of FORMS) expect(sellPrice(monster(id), rules)).toBe(1500);
    expect(sellPrice(monster('thumpadon_prism'), rules)).toBe(4000);
  });
  it('creaturesMade includes the secret, and planAnimation makes one secret step', () => {
    const r = dragMerge(row(champ('fire'), champ('lava')), 0, 1, rules);
    expect(creaturesMade(r.events)).toEqual([{ kind: 'thumpadon', level: 10 }]);
    expect(planAnimation(r.events, 0)).toEqual([{ type: 'secret', from: 0, to: 1, a: 'fire', b: 'lava', kind: 'thumpadon', level: 10 }]);
  });
});

describe('secret monsters in a fight', () => {
  type Hit = Extract<FightEvent, { type: 'hit' }>;
  /** A single fight level with enemies of these creature levels. */
  const against = (...levels: number[]): FightRules => ({
    ...rules,
    fight: { ...rules.fight, levels: [{ level: 1, boss: false, powerMultiplier: 1, enemies: levels.map((level) => ({ element: 'water', level })) }] },
  });
  const blast = (events: FightEvent[], tick: number): Hit[] => events.filter((e): e is Hit => e.type === 'hit' && e.side === 'player' && e.tick === tick);
  const noRng = (): number => {
    throw new Error('rng used');
  };

  it('a form and the finale have a flat power, whatever the level', () => {
    for (const level of [1, 10]) {
      for (const id of FORMS) expect(creaturePower(id, level, rules)).toBe(4000);
      expect(creaturePower('thumpadon_prism', level, rules)).toBe(10000);
    }
    expect(teamStrength(row(monster('thumpadon'), monster('thumpadon_prism')), rules)).toBe(14000);
  });
  it('each form is stronger than its two champion parents added together', () => {
    for (const f of data.secret.forms) {
      expect(creaturePower(f.id, data.secret.level, rules)).toBeGreaterThan(teamStrength(row(champ(f.a), champ(f.b)), rules));
    }
  });
  it('the finale is stronger than two forms', () => {
    expect(creaturePower('thumpadon_prism', 10, rules)).toBeGreaterThan(2 * creaturePower('thumpadon', 10, rules));
  });
  it('hits every living enemy each tick, sharing its power between them, without using rng', () => {
    for (const [id, power] of [['thumpadon', 4000], ['thumpadon_prism', 10000]] as const) {
      const hits = blast(simulateFight(row(monster(id)), 1, noRng, against(10, 10, 10)).events, 1);
      expect(hits.map((h) => h.to)).toEqual([0, 1, 2]);
      for (const h of hits) {
        expect(h).toMatchObject({ from: 0, strong: false });
        expect(h.damage).toBeCloseTo((power * TICK_SECONDS) / 3);
      }
      expect(hits.reduce((s, h) => s + h.damage, 0)).toBeCloseTo(power * 0.5);
    }
  });
  it('shares only between the enemies alive at the start of the tick', () => {
    const { events } = simulateFight(row(monster('thumpadon')), 1, noRng, against(1, 10, 10));
    expect(events).toContainEqual({ type: 'down', tick: 1, side: 'enemy', index: 0 });
    const second = blast(events, 2);
    expect(second.map((h) => h.to)).toEqual([1, 2]);
    for (const h of second) expect(h.damage).toBeCloseTo(1000);
  });
  it('the other creatures still hit one enemy each', () => {
    const hits = blast(simulateFight(row(monster('thumpadon'), { kind: 'fire', level: 1 }), 1, mulberry32(1), against(10, 10, 10)).events, 1);
    expect(hits.map((h) => h.from)).toEqual([0, 0, 0, 1]);
  });
});

describe('the entrance timeline', () => {
  it('first Thumpadon: three footsteps, each shaking harder, at most 5 seconds', () => {
    const t = entranceTimeline(true);
    expect(t.steps).toHaveLength(3);
    expect(t.steps[1]!.shake).toBeGreaterThan(t.steps[0]!.shake);
    expect(t.steps[2]!.shake).toBeGreaterThan(t.steps[1]!.shake);
    expect(t.endMs).toBeLessThanOrEqual(5000);
  });
  it('other forms: one footstep, at most 2.5 seconds', () => {
    const t = entranceTimeline(false);
    expect(t.steps).toHaveLength(1);
    expect(t.endMs).toBeLessThanOrEqual(2500);
  });
  it('goes dark, then steps, then eyes, then the monster, the roar and the shrink, in that order', () => {
    for (const first of [true, false]) {
      const t = entranceTimeline(first);
      const order = [t.darkMs, ...t.steps.map((s) => s.at), t.eyesAt, t.appearAt, t.roarAt, t.shrinkAt, t.endMs];
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(new Set(order).size).toBe(order.length);
    }
  });
});

describe('the monster on the board', () => {
  it('stands near the bottom of its cell, taller than the cell, and no wider than two cells', () => {
    for (const [body, width] of [[264, 392], [272, 460], [280, 332]] as const) {
      const fit = secretSpriteFit(200, body, width);
      expect(fit.feetY).toBeGreaterThan(200 * 0.35);
      expect(fit.feetY).toBeLessThanOrEqual(100);
      expect(body * fit.scale).toBeGreaterThan(200);
      expect(body * fit.scale).toBeLessThanOrEqual(200 * 1.36);
      expect(width * fit.scale).toBeLessThanOrEqual(400);
    }
  });
});

describe('how big the giants stand', () => {
  const tall = (id: string): number => {
    const a = monsterDef(id)!.anchors;
    return a.bodyHeight * secretSpriteFit(1, a.bodyHeight, a.bodyWidth, id === data.secret.finale.id).scale;
  };

  it('every form is the same height and the finale is the biggest', () => {
    for (const f of data.secret.forms) expect(tall(f.id), f.id).toBeCloseTo(1.29, 5);
    expect(tall(data.secret.finale.id)).toBeCloseTo(1.5, 5);
  });
});
