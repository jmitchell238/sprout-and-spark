import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { backgroundFor, uiFor, worldView } from '../src/data/worlds';
import { monsterDef } from '../src/render/anim/monsterDefs';
import { artKey } from '../src/render/artKey';
import { bookPages } from '../src/render/book';
import { boardLayout, eruptionStyle, FRAME_PAD, projectileStyle } from '../src/render/feel';
import { buddySpot } from '../src/render/hatchArt';
import { slotEntry } from '../src/render/journal';
import { megaPoints } from '../src/render/megaLook';
import { worldArt } from '../src/render/worldArt';
import { collectFriend, friendReward } from '../src/save/friends';
import { bigHatch, bossEggs, eggReady, extraCoins } from '../src/save/hatch';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard, dragMerge, secretResult, tapMerge, type Board, type Cell, type Piece } from '../src/sim/board';
import { giantBossKind, giantsUnlocked, pieceFightPower } from '../src/sim/fight';
import { rulesFromData } from '../src/sim/rules';

const assets = Object.keys(import.meta.glob('../public/assets/**/*'));
const exists = (file: string): boolean => assets.includes(`../public/assets/${file}`);
const data = loadGameData();
const boardOf = (...cells: Cell[]): Board => ({ cols: cells.length, rows: 1, cells });
const champ = (kind: string): Piece => ({ kind, level: 10, champion: true });
const FROM_EARLIER = ['thumpadon', 'thumpadon_frost', 'thumpadon_crystal', 'thumpadon_moon', 'thumpadon_dino', 'thumpadon_star', 'thumpadon_robot', 'thumpadon_candy', 'thumpadon_space', 'thumpadon_sun', 'thumpadon_mars', 'thumpadon_saturn'];

const WORLDS = [
  {
    n: 4, id: 'moon', giant: 'thumpadon_moon', partner: 'mooncroc', style: 'moons',
    beats: { water: 'fire', fire: 'earth', earth: 'moon', moon: 'water' },
    mixes: [['fire', 'lantern'], ['water', 'mooncroc'], ['earth', 'mushroom']],
    others: ['thumpadon', 'thumpadon_grove'], later: ['fire', 'lava', 'thumpadon'],
    names: ['Moonseed', 'Moon Tiger', 'Panda King', 'Croc King', 'Forest King', 'Lunadon'],
  },
  {
    n: 5, id: 'dino', giant: 'thumpadon_dino', partner: 'spino', style: 'lavarocks',
    beats: { dino: 'fire', fire: 'earth', earth: 'air', air: 'dino' },
    mixes: [['fire', 'spino'], ['earth', 'fossil'], ['air', 'ptero']],
    others: ['thumpadon', 'thumpadon_storm'], later: ['air', 'lightning', 'thumpadon_storm'],
    names: ['Pip', 'King Rex', 'Spino King', 'Fossil King', 'Sky King', 'Volcadon'],
  },
  {
    n: 6, id: 'star', giant: 'thumpadon_star', partner: 'comet', style: 'starshards',
    beats: { water: 'fire', fire: 'star', star: 'air', air: 'water' },
    mixes: [['fire', 'comet'], ['water', 'jellystar'], ['air', 'pegastar']],
    others: ['thumpadon_tidal', 'thumpadon_storm'], later: ['water', 'rain_cloud', 'thumpadon_tidal'],
    names: ['Twinkle', 'Galaxy Dragon', 'Comet King', 'Jelly King', 'Pegastar King', 'Cosmodon'],
  },
  {
    n: 7, id: 'robot', giant: 'thumpadon_robot', partner: 'rocket', style: 'sparkbolts',
    beats: { water: 'fire', fire: 'earth', earth: 'robot', robot: 'water' },
    mixes: [['fire', 'rocket'], ['water', 'subbot'], ['earth', 'digger']],
    others: ['thumpadon', 'thumpadon_grove'], later: ['fire', 'lava', 'thumpadon'],
    names: ['Beep', 'King Mech', 'Rocket King', 'Subbot King', 'Digger King', 'Robodon'],
  },
  {
    n: 8, id: 'candy', giant: 'thumpadon_candy', partner: 'toffee', style: 'rockcandy',
    beats: { candy: 'fire', fire: 'earth', earth: 'air', air: 'candy' },
    mixes: [['fire', 'toffee'], ['earth', 'cookie'], ['air', 'cotton']],
    others: ['thumpadon', 'thumpadon_storm'], later: ['fire', 'lava', 'thumpadon'],
    names: ['Sprinkle', 'Sundae Unicorn', 'Toffee King', 'Cookie King', 'Cotton Queen', 'Sugadon'],
  },
  {
    n: 9, id: 'space', giant: 'thumpadon_space', partner: 'meteor', style: 'moonstones',
    beats: { space: 'water', earth: 'space', water: 'fire', fire: 'earth' },
    mixes: [['fire', 'meteor'], ['water', 'astroseal'], ['earth', 'crater']],
    others: ['thumpadon', 'thumpadon_grove'], later: ['fire', 'lava', 'thumpadon'],
    names: ['Nibbles', 'Silver Dragon', 'Meteor King', 'Walrus King', 'Crater King', 'Astrodon'],
  },
  {
    n: 10, id: 'sun', giant: 'thumpadon_sun', partner: 'flare', style: 'sunbursts',
    beats: { sun: 'earth', water: 'sun', earth: 'air', air: 'water' },
    mixes: [['water', 'sunfish'], ['earth', 'sunflower'], ['air', 'flare']],
    others: ['thumpadon_tidal', 'thumpadon_grove'], later: ['water', 'rain_cloud', 'thumpadon_tidal'],
    names: ['Glint', 'Sun Griffin', 'Ocean King', 'Sunflower King', 'Flare King', 'Solardon'],
  },
  {
    n: 11, id: 'mars', giant: 'thumpadon_mars', partner: 'rover', style: 'marsrocks',
    beats: { mars: 'air', fire: 'mars', water: 'fire', air: 'water' },
    mixes: [['fire', 'rover'], ['water', 'martian'], ['air', 'saucer']],
    others: ['thumpadon_tidal', 'thumpadon_storm'], later: ['water', 'rain_cloud', 'thumpadon_tidal'],
    names: ['Zig', 'Ruby Dragon', 'Rover King', 'Martian King', 'Mothership', 'Marsadon'],
  },
  {
    n: 12, id: 'saturn', giant: 'thumpadon_saturn', partner: 'firering', style: 'gemshards',
    beats: { saturn: 'fire', air: 'saturn', fire: 'earth', earth: 'air' },
    mixes: [['fire', 'firering'], ['earth', 'geode'], ['air', 'nebula']],
    others: ['thumpadon', 'thumpadon_storm'], later: ['fire', 'lava', 'thumpadon'],
    names: ['Ringling', 'Amethyst Dragon', 'Flame Monarch', 'Geode King', 'Nebula Queen', 'Ringadon'],
  },
] as const;

for (const w of WORLDS) {
  describe(`world ${w.n}, ${w.id}`, () => {
    const view = worldView(data, w.n);
    const rules = rulesFromData(data, w.n);
    it('the strength wheel goes round', () => expect(rules.beats).toEqual(w.beats));
    it('has its three mixes', () => {
      for (const [other, result] of w.mixes) {
        expect(tapMerge(boardOf({ kind: w.id, level: 9 }, { kind: other, level: 9 }), 0, rules).board.cells[0]).toEqual({ kind: result, level: 10 });
      }
    });
    it('its own giant comes first, then the others that can be made here', () => {
      expect(dragMerge(boardOf(champ(w.id), champ(w.partner)), 0, 1, rules, false).events[0]).toMatchObject({ type: 'secret', kind: w.giant });
      const [a, b, form] = w.later;
      expect(secretResult(champ(a), champ(b), rules, false)).toBeNull();
      expect(secretResult(champ(a), champ(b), rules, true)).toBe(form);
      expect(giantsUnlocked(FROM_EARLIER.filter((g) => g !== w.giant).map((g) => `${g}:10`), rules)).toBe(false);
      expect(view.secret.forms.map((f) => f.id)).toEqual([w.giant, ...w.others]);
      expect(giantBossKind(40, rules)).toBe(w.giant);
    });
    it('is twice as strong again', () => {
      // An element both worlds have (a world without it would count it as a mix).
      const both = view.elements.elements.map((e) => e.id).find((id) => rulesFromData(data, w.n - 1).beats[id])!;
      const cat: Piece = { kind: both, level: 5 };
      expect(pieceFightPower(cat, rules)).toBe(2 * pieceFightPower(cat, rulesFromData(data, w.n - 1)));
    });
    it('has every picture, name and look', () => {
      const slots = bookPages(view, new Set([`${w.giant}:10`])).flatMap((p) => p.slots);
      for (const s of slots) {
        expect(exists(`creatures/${artKey(s.kind, s.level)}.png`), s.kind).toBe(true);
        expect(slotEntry(view, s).text.length).toBeLessThanOrEqual(120);
      }
      const names = slots.map((s) => slotEntry(view, s).name);
      for (const name of w.names) expect(names).toContain(name);
      for (const screen of ['board', 'fight', 'map']) expect(exists(`bg/${backgroundFor(view, screen)}.jpg`)).toBe(true);
      expect(uiFor(view, 'tile')).toBe(`tile_${w.id}`);
      expect(exists(`ui/tile_${w.id}.png`)).toBe(true);
      expect(exists(`anim/${w.giant}_glow.png`)).toBe(true);
      expect(monsterDef(w.giant)!.anchors.actions.roar!.launch).toHaveLength(4);
      expect(eruptionStyle(w.giant)).toBe(w.style);
      for (const action of ['idle', 'stomp', 'roar'] as const) for (let n = 0; n < 4; n++) expect(megaPoints(w.giant, action, n)!.crown.y).toBeLessThan(megaPoints(w.giant, action, n)!.eye.y);
      const looks = [w.id, ...w.mixes.map(([, k]) => k), 'nothing'].map((k) => JSON.stringify(projectileStyle(k)));
      expect(new Set(looks).size).toBe(5);
    });
    it('loads its own giant and the babies of the worlds before', () => {
      const art = worldArt(w.n);
      expect(art.giants).toEqual([w.giant]);
      expect(art.babies).toEqual(FROM_EARLIER.slice(1, w.n - 1));
    });
  });
}

describe('from Crystal Cave to the last world', () => {
  const cave: SaveData = { ...defaultSave(), world: 3, worldsSeen: 3, hatches: 2, buddies: ['thumpadon', 'thumpadon_frost'], fightLevel: 110, found: ['thumpadon:10', 'thumpadon_frost:10', 'thumpadon_crystal:10'], board: createBoard(5, 5) };
  /** chain[w] is the save that has just hatched into world w. */
  const chain: Record<number, SaveData> = { 3: cave };
  for (let w = 4; w <= data.worlds.length; w++) {
    const before = chain[w - 1]!;
    chain[w] = bigHatch({ ...before, fightLevel: 110, found: [...new Set([...before.found, `${data.worlds[w - 2]!.unlockGiant}:10`])] }, data)!;
  }
  const jungle = chain[4]!;
  const volcano = chain[5]!;
  const stars = chain[6]!;
  it('each egg brings its baby, the save keeps them, and the last world has no egg', () => {
    for (let w = 4; w <= data.worlds.length; w++) expect(chain[w], `world ${w}`).toMatchObject({ world: w, buddies: FROM_EARLIER.slice(0, w - 1), fightLevel: 1 });
    const last = chain[data.worlds.length]!;
    expect(migrateSave(JSON.parse(JSON.stringify(last)))).toEqual(last);
    expect(eggReady({ ...last, fightLevel: 199, found: [...last.found, `${data.worlds.at(-1)!.unlockGiant}:10`] }, data)).toBe(false);
  });
  it('Baby Gemadon digs up a quarter more coins, Baby Lunadon a lucky egg from a boss', () => {
    expect([extraCoins(cave, data, 100), extraCoins(jungle, data, 100), extraCoins(volcano, data, 10)]).toEqual([0, 25, 3]);
    expect([bossEggs(jungle, true), bossEggs(volcano, true), bossEggs(volcano, false)]).toEqual([0, 1, 0]);
  });
  it('Baby Volcadon adds a lucky egg to every wish, on the card and in the pay', () => {
    const rules = rulesFromData(data, 6);
    for (const slot of [0, 1, 2]) expect(friendReward(stars, slot, rules).luckyEggs - friendReward(volcano, slot, rules).luckyEggs).toBe(1);
    const asking = { ...stars, requests: [{ type: 'merge', kind: '', level: 0, count: 1, progress: 1, face: '' }, null, null] } as unknown as SaveData;
    const paid = collectFriend(asking, 0, () => 0.5, rules)!;
    expect(paid.save.luckyEggs).toBe(asking.luckyEggs + paid.reward.luckyEggs);
    expect(paid.reward).toEqual(friendReward(asking, 0, rules));
  });
  it('the babies stand on the open ground at the bottom right, clear of the board, the nest and the pot', () => {
    for (let w = 1600; w <= 2600; w += 20) {
      for (const [cols, rows] of [[4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as const) {
        const l = boardLayout(w, cols, rows);
        for (let n = 1; n <= 11; n++) {
          const spots = Array.from({ length: n }, (_, i) => buddySpot(i, n, l.babies));
          const at = `${w} ${cols}x${rows}, ${n}`;
          expect(spots[0]!.h, at).toBeGreaterThanOrEqual(70);
          expect(Math.min(...spots.map((s) => s.x)) - spots[0]!.h / 2, at).toBeGreaterThanOrEqual(l.grid.left + l.grid.cell * cols + FRAME_PAD);
          expect(Math.max(...spots.map((s) => s.x)) + spots[0]!.h / 2, at).toBeLessThanOrEqual(w);
          for (const s of spots) expect(s.y - s.h, at).toBeGreaterThanOrEqual(Math.max(l.nest.y + l.nest.h / 2, l.jar.y + l.jar.h / 2));
        }
      }
    }
  });
});
