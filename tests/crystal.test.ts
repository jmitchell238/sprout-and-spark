import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { backgroundFor, uiFor, worldView } from '../src/data/worlds';
import { monsterDef } from '../src/render/anim/monsterDefs';
import { artKey } from '../src/render/artKey';
import { bookPages } from '../src/render/book';
import { eruptionStyle, projectileStyle } from '../src/render/feel';
import { slotEntry } from '../src/render/journal';
import { megaPoints } from '../src/render/megaLook';
import { worldArt } from '../src/render/worldArt';
import { bigHatch, bringsMatch } from '../src/save/hatch';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard, dragMerge, secretResult, spawnEggs, tapMerge, type Board, type Cell, type Piece } from '../src/sim/board';
import { giantBossKind, giantsUnlocked, pieceFightPower, strengthMultiplier } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';

const assets = Object.keys(import.meta.glob('../public/assets/**/*'));
const exists = (file: string): boolean => assets.includes(`../public/assets/${file}`);
const data = loadGameData();
const cave = worldView(data, 3);
const rules = rulesFromData(data, 3);
const GEM = 'thumpadon_crystal';
const boardOf = (...cells: Cell[]): Board => ({ cols: cells.length, rows: 1, cells });
const champ = (kind: string): Piece => ({ kind, level: 10, champion: true });

describe('Crystal Cave', () => {
  it('crystal takes earth\'s place, and the wheel still goes round', () => {
    expect(rules.beats).toEqual({ water: 'fire', fire: 'crystal', crystal: 'air', air: 'water' });
    expect(strengthMultiplier('fire', 'crystal', rules)).toBe(1.5);
    expect(rulesFromData(data).beats.fire).toBe('earth');
  });
  it('mixes make Opal, Pearl and Glimmer', () => {
    for (const [other, result] of [['fire', 'opal'], ['water', 'pearl'], ['air', 'glimmer']] as const) {
      expect(tapMerge(boardOf({ kind: 'crystal', level: 9 }, { kind: other, level: 9 }), 0, rules).board.cells[0]).toEqual({ kind: result, level: 10 });
    }
  });
  it('Gemadon is a crowned lion and a crowned Opal, and comes first; then Tidal, Storm and Prism', () => {
    expect(dragMerge(boardOf(champ('crystal'), champ('opal')), 0, 1, rules, false).events[0]).toMatchObject({ type: 'secret', kind: GEM });
    expect(secretResult(champ('air'), champ('lightning'), rules, false)).toBeNull();
    expect(secretResult(champ('air'), champ('lightning'), rules, true)).toBe('thumpadon_storm');
    expect(giantsUnlocked(['thumpadon:10', 'thumpadon_frost:10'], rules)).toBe(false);
    expect(cave.secret.forms.map((f) => f.id)).toEqual([GEM, 'thumpadon_tidal', 'thumpadon_storm']);
    expect(giantBossKind(40, rules)).toBe(GEM);
  });
  it('is twice as strong again', () => {
    const cat: Piece = { kind: 'water', level: 5 };
    expect(pieceFightPower(cat, rules)).toBe(2 * pieceFightPower(cat, rulesFromData(data, 2)));
  });
  it('has every picture, name and look', () => {
    const slots = bookPages(cave, new Set([`${GEM}:10`])).flatMap((p) => p.slots);
    for (const s of slots) {
      expect(exists(`creatures/${artKey(s.kind, s.level)}.png`), s.kind).toBe(true);
      expect(slotEntry(cave, s).text.length).toBeLessThanOrEqual(120);
    }
    const names = slots.map((s) => slotEntry(cave, s).name);
    for (const name of ['Twinkle', 'Diamond Lion', 'Salamander King', 'Turtle King', 'Moth King', 'Gemadon']) expect(names).toContain(name);
    for (const screen of ['board', 'fight', 'map']) expect(exists(`bg/${backgroundFor(cave, screen)}.jpg`)).toBe(true);
    expect(uiFor(cave, 'tile')).toBe('tile_crystal');
    expect(exists('ui/tile_crystal.png')).toBe(true);
    expect(exists(`anim/${GEM}_glow.png`)).toBe(true);
    expect(monsterDef(GEM)!.anchors.actions.roar!.launch).toHaveLength(4);
    expect(eruptionStyle(GEM)).toBe('gems');
    for (const action of ['idle', 'stomp', 'roar'] as const) for (let n = 0; n < 4; n++) expect(megaPoints(GEM, action, n)!.crown.y).toBeLessThan(megaPoints(GEM, action, n)!.eye.y);
    const looks = ['crystal', 'opal', 'pearl', 'glimmer'].map((k) => JSON.stringify(projectileStyle(k)));
    expect(new Set([...looks, JSON.stringify(projectileStyle('nothing'))]).size).toBe(5);
  });
  it('loads Gemadon, and the picture of Baby Frostadon by the nest', () => {
    expect(worldArt(3)).toEqual({ backgrounds: ['board_crystal', 'fight_crystal', 'map_crystal'], ui: ['tile_crystal'], giants: [GEM], babies: ['thumpadon_frost'] });
  });
});

describe('from Snowy Peaks to Crystal Cave', () => {
  const ready: SaveData = { ...defaultSave(), world: 2, worldsSeen: 2, hatches: 1, buddies: ['thumpadon'], fightLevel: 110, found: ['thumpadon:10', 'thumpadon_frost:10'], board: createBoard(5, 5) };
  const after = bigHatch(ready, data)!;
  it('brings Baby Frostadon and is kept by the save', () => {
    expect(after).toMatchObject({ world: 3, worldsSeen: 3, hatches: 2, buddies: ['thumpadon', 'thumpadon_frost'], fightLevel: 1 });
    expect(migrateSave(JSON.parse(JSON.stringify(after)))).toEqual(after);
    expect(bringsMatch(after)).toBe(true);
    expect(bringsMatch(ready)).toBe(false);
  });
  const next = (b: Board, helps: boolean, seed: number): unknown => {
    const e = spawnEggs(b, mulberry32(seed), { crystal: 6, fire: 6, water: 6, air: 6 }, { ...rules, egg: { ...rules.egg, luckyChance: 0 } }, 0, helps).events[0]!;
    return e.type === 'hatch' ? `${e.kind}:${e.level}` : null;
  };
  it('Baby Frostadon brings a partner whenever nothing matches, and only then', () => {
    const alone = boardOf({ kind: 'crystal', level: 2 }, null, { kind: 'opal', level: 5 });
    for (let seed = 1; seed <= 30; seed++) expect(next(alone, true, seed)).toBe('crystal:2');
    // Since 0.0.071 every world does this by itself.
    for (let seed = 1; seed <= 30; seed++) expect(next(alone, false, seed)).toBe('crystal:2');
    const pair = boardOf({ kind: 'crystal', level: 2 }, null, { kind: 'crystal', level: 2 });
    for (let seed = 1; seed <= 30; seed++) expect(next(pair, true, seed)).toBe(next(pair, false, seed));
  });
  it('every world does that by itself', () => {
    const egg = (world: number, seed: number): unknown => {
      const r = rulesFromData(data, world);
      const kind = r.egg.elements.find((e) => e.weight > 0)!.id;
      const e = spawnEggs(boardOf({ kind, level: 2 }, null, { kind: 'mud', level: 5 }), mulberry32(seed), { [kind]: 6 }, r).events[0]!;
      return e.type === 'hatch' && e.kind === kind && e.level === 2;
    };
    const always = (world: number): boolean => Array.from({ length: 30 }, (_, i) => egg(world, i + 1)).every(Boolean);
    expect(always(2)).toBe(true);
    expect(always(1)).toBe(true);
  });
  it('an empty board, or one with nothing an egg can match, just gets an egg', () => {
    for (const b of [boardOf(null, null), boardOf({ kind: 'opal', level: 5 }, null)]) expect(next(b, true, 4)).toBe(next(b, false, 4));
  });
});
