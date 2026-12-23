import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { worldView, backgroundFor, uiFor, backingColor } from '../src/data/worlds';
import { monsterDef } from '../src/render/anim/monsterDefs';
import { allArtKeys, artKey } from '../src/render/artKey';
import { bookPages } from '../src/render/book';
import { eruptionStyle } from '../src/render/feel';
import { EYES, megaPoints } from '../src/render/megaLook';
import { worldArt } from '../src/render/worldArt';
import { bookKeys, giantBossTest, placeMegaTest, placeSecretPair, setWorld, unlockBook } from '../src/save/debug';
import { milestoneIds, milestoneLabel } from '../src/save/playLog';
import { defaultSave } from '../src/save/types';
import { dragMerge, secretResult, sellPrice, type Cell, type Piece } from '../src/sim/board';
import { enemyTeamFor, giantBossKind, giantsUnlocked, pieceFightPower } from '../src/sim/fight';
import { rulesFromData } from '../src/sim/rules';

const assets = Object.keys(import.meta.glob('../public/assets/**/*'));
const exists = (file: string): boolean => assets.includes(`../public/assets/${file}`);

const data = loadGameData();
const snow = worldView(data, 2);
const rules = rulesFromData(data, 2);
const meadow = rulesFromData(data);
const FROST = 'thumpadon_frost';
const champ = (kind: string): Piece => ({ kind, level: 10, champion: true });
const giant = (kind: string, mega?: number): Piece => ({ kind, level: 10, ...(mega ? { mega } : {}) });
const row = (...cells: Cell[]) => ({ cols: cells.length, rows: 1, cells });

describe('Frostadon: Snowy Peaks\' own secret giant', () => {
  it('is ice champion + yeti champion, and is that world\'s unlock giant', () => {
    expect(data.full.secret.forms.find((f) => f.id === FROST)).toMatchObject({ name: 'Frostadon', a: 'ice', b: 'yeti' });
    expect(snow.secret.unlock).toBe(FROST);
    expect(snow.secret.forms.map((f) => f.id)).toEqual([FROST, 'thumpadon_tidal', 'thumpadon_grove']);
    const r = dragMerge(row(champ('ice'), champ('yeti')), 0, 1, rules, false);
    expect(r.events[0]).toMatchObject({ type: 'secret', kind: FROST, level: 10 });
  });

  it('no other giant can be made there until that player has found him, whatever they found elsewhere', () => {
    expect(giantsUnlocked(['thumpadon:10', 'thumpadon_tidal:10'], rules)).toBe(false);
    expect(secretResult(champ('water'), champ('rain_cloud'), rules, false)).toBeNull();
    expect(secretResult(champ('earth'), champ('mud'), rules, false)).toBeNull();
    expect(secretResult(giant('thumpadon_tidal'), giant('thumpadon_grove'), rules, false)).toBeNull();
    expect(enemyTeamFor(40, rules, giantsUnlocked(['thumpadon:10'], rules)).giant).toBeUndefined();
    expect(bookPages(snow, new Set(['thumpadon:10'])).map((p) => p.id)).not.toContain('secret');
    expect(giantsUnlocked([`${FROST}:10`], rules)).toBe(true);
    expect(secretResult(champ('water'), champ('rain_cloud'), rules, true)).toBe('thumpadon_tidal');
    expect(secretResult(champ('earth'), champ('mud'), rules, true)).toBe('thumpadon_grove');
  });

  it('Prism is still any two different giants', () => {
    expect(secretResult(giant(FROST), giant('thumpadon_tidal'), rules, true)).toBe('thumpadon_prism');
    expect(secretResult(giant(FROST), giant(FROST), rules, true)).toBeNull();
  });

  it('has a giant\'s power (twice Meadow\'s, like everybody there), price and Mega levels', () => {
    expect(pieceFightPower(giant(FROST), rules)).toBe(2 * 4000);
    expect(pieceFightPower(giant(FROST, 8), rules)).toBe(2 * 12000);
    expect(sellPrice(giant(FROST), rules)).toBe(1500);
    expect(dragMerge(row(champ('ice'), giant(FROST, 7)), 0, 1, rules).board.cells[1]).toEqual(giant(FROST, 8));
  });

  it('takes the first giant boss turn in Snowy Peaks, then the others possible there', () => {
    expect([40, 50, 60, 70, 80].map((l) => giantBossKind(l, rules))).toEqual([FROST, 'thumpadon_tidal', 'thumpadon_grove', 'thumpadon_prism', FROST]);
  });

  it('is nowhere in world 1', () => {
    expect(data.secret.forms.map((f) => f.id)).not.toContain(FROST);
    expect(data.secret.unlock).toBe('thumpadon');
    for (const found of [undefined, new Set(['thumpadon:10', `${FROST}:10`])]) expect(bookPages(data, found).flatMap((p) => p.slots.map((s) => s.kind))).not.toContain(FROST);
    for (let l = 40; l <= 300; l += 10) expect(enemyTeamFor(l, meadow, true).enemies[0]!.kind).not.toBe(FROST);
    expect(secretResult(giant(FROST), giant('thumpadon'), meadow, true)).toBeNull();
    expect(giantsUnlocked([`${FROST}:10`], meadow)).toBe(false);
    const save = { ...defaultSave(), world: 2, board: { cols: 1, rows: 1, cells: [giant(FROST)] as Cell[] } };
    expect(setWorld(save, data, 1).board!.cells.filter(Boolean)).toEqual([]);
  });

  it('has a book slot, journal text and a play-log name', () => {
    const page = bookPages(snow, new Set([`${FROST}:10`])).at(-1)!;
    expect(page.id).toBe('secret');
    expect(page.tab.kind).toBe(FROST);
    expect(page.slots.map((s) => s.kind)).toEqual([FROST, 'thumpadon_tidal', 'thumpadon_grove', 'thumpadon_prism']);
    expect(data.journal.entries[FROST]!.name).toBe('Frostadon');
    expect(data.journal.entries[FROST]!.text.length).toBeLessThanOrEqual(120);
    const save = { ...defaultSave(), found: [`${FROST}:10`] };
    expect(milestoneIds(save, data)).toContain(`giant:${FROST}`);
    expect(milestoneLabel(`giant:${FROST}`, data)).toBe('Frostadon');
    expect(bookKeys(snow)).not.toContain(`${FROST}:10`);
    expect(unlockBook(defaultSave(), snow).found).not.toContain(`${FROST}:10`);
  });

  it('grown-up tools use him in world 2', () => {
    const save = setWorld(defaultSave(), data, 2);
    expect(placeSecretPair(save, snow).board!.cells.slice(0, 2).map((c) => c!.kind)).toEqual(['ice', 'yeti']);
    expect(placeMegaTest(save, snow).board!.cells[0]!.kind).toBe(FROST);
    expect(giantBossTest(save, snow).found).toContain(`${FROST}:10`);
  });

  it('has pictures, a sheet, a glow layer, an eruption and points on every frame', () => {
    expect(allArtKeys()).toContain(FROST);
    expect(artKey(FROST, 10)).toBe(FROST);
    for (const f of [`creatures/${FROST}.png`, `anim/${FROST}.png`, `anim/${FROST}.json`, `anim/${FROST}_anchors.json`, `anim/${FROST}_glow.png`]) expect(exists(f), f).toBe(true);
    const def = monsterDef(FROST)!;
    expect(def.anchors.actions.roar!.launch).toHaveLength(4);
    expect(eruptionStyle(FROST)).toBe('ice');
    expect(EYES[FROST]).toBeDefined();
    const { cell } = def.anchors;
    for (const action of ['idle', 'stomp', 'roar'] as const) {
      for (let n = 0; n < 4; n++) {
        const p = megaPoints(FROST, action, n)!;
        expect(p.sparks).toHaveLength(4);
        for (const q of [p.eye, p.crown]) {
          expect(Math.abs(q.x)).toBeLessThan(cell.w / 2);
          expect(q.y).toBeLessThan(0);
          expect(-q.y).toBeLessThan(cell.h);
        }
        // The crown sits above the eye.
        expect(p.crown.y).toBeLessThan(p.eye.y);
      }
    }
  });
});

describe('Snowy Peaks screens', () => {
  it('has its own board, fight and map pictures, tile and grid backing; Meadow is as before', () => {
    for (const screen of ['board', 'fight', 'map']) {
      expect(backgroundFor(data, screen)).toBe(screen);
      expect(backgroundFor(snow, screen)).toBe(`${screen}_snow`);
      expect(exists(`bg/${screen}_snow.jpg`)).toBe(true);
    }
    expect(backgroundFor(snow, 'shop')).toBe('shop');
    expect(uiFor(data, 'tile')).toBe('tile');
    expect(uiFor(snow, 'tile')).toBe('tile_snow');
    expect(backingColor(data)).toBe(0x3f6b22);
    expect(backingColor(snow)).not.toBe(0x3f6b22);
    expect(exists('ui/tile_snow.png')).toBe(true);
  });

  it('loads a world\'s extra pictures only for that world', () => {
    expect(worldArt(1)).toEqual({ backgrounds: [], ui: [], giants: [], babies: [] });
    expect(worldArt(2)).toEqual({ backgrounds: ['board_snow', 'fight_snow', 'map_snow'], ui: ['tile_snow'], giants: [FROST], babies: [] });
    expect(worldArt(99)).toEqual({ backgrounds: [], ui: [], giants: [], babies: [] });
  });
});
