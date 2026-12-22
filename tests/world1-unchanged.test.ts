/**
 * Characterization of world 1 (Meadow), captured BEFORE worlds were added: the same numbers, the same rng use, the same
 * enemy teams, fights, shop lists and book pages. If a hash changes, world 1 changed. Update a value only for a change
 * to world 1 that was asked for. 2026-12-22: the pacing bot, enemy teams and fights changed with the enemy strength curve
 * (James: "Go for it").
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { bookPages } from '../src/render/book';
import { projectileStyle } from '../src/render/feel';
import { bookKeys } from '../src/save/debug';
import { createBoard, giftLuckyEgg, rescueBoard, spawnEggs, type BestLevels, type Board, type Cell } from '../src/sim/board';
import { enemyTeamFor, simulateFight, teamStrength } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';
import { buy, shopItems, shopShelves } from '../src/sim/shop';
import { createPacingContext, runBot } from './helpers/pacing-bot';

/** FNV-1a of the JSON text. */
function hash(value: unknown): string {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(value)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

const data = loadGameData();
const rules = rulesFromData(data);
const ELEMENTS = ['fire', 'water', 'earth', 'air'];
const KINDS = [...ELEMENTS, 'steam', 'lava', 'lightning', 'mud', 'rain_cloud', 'dust_bunny'];
const SECRETS = ['thumpadon', 'thumpadon_tidal', 'thumpadon_prism'];

function randomBoard(seed: number): Board {
  const rng = mulberry32(seed);
  const board = createBoard(5, 5);
  board.cells = board.cells.map((): Cell => {
    const roll = rng();
    if (roll < 0.2) return null;
    if (roll > 0.97) return { kind: SECRETS[Math.floor(rng() * SECRETS.length)]!, level: 10, mega: 1 + Math.floor(rng() * 8) };
    const piece: Cell = { kind: KINDS[Math.floor(rng() * KINDS.length)]!, level: 1 + Math.floor(rng() * 10) };
    if (piece.level === 10 && rng() < 0.5) piece.champion = true;
    return piece;
  });
  return board;
}

const best: BestLevels = { fire: 7, water: 3, earth: 10 };
const found = [...KINDS.flatMap((k) => [1, 4, 7, 10].map((l) => `${k}:${l}`)), 'fire:2', 'air:9', 'thumpadon:10'];

describe('world 1 is unchanged', () => {
  it('pacing bot, 20 seeds', () => {
    const ctx = createPacingContext();
    const runs = Array.from({ length: 20 }, (_, i) => runBot(i + 1, ctx, { maxTaps: 3000 }));
    expect(hash(runs)).toBe('adc6d000');
  });

  it('enemy teams, levels 1 to 200, with and without giant bosses', () => {
    const teams = Array.from({ length: 200 }, (_, i) => [enemyTeamFor(i + 1, rules, false), enemyTeamFor(i + 1, rules, true)]);
    expect(hash(teams)).toBe('b7153ec3');
  });

  it('fights and team strength', () => {
    const out = Array.from({ length: 60 }, (_, i) => {
      const board = randomBoard(i + 1);
      const rng = mulberry32(1000 + i);
      return [teamStrength(board, rules), simulateFight(board, 1 + i * 3, rng, rules, i % 2 === 0), rng()];
    });
    expect(hash(out)).toBe('09a2d5a5');
  });

  it('eggs, gift eggs and rescue', () => {
    const rng = mulberry32(5);
    let board = createBoard(7, 7);
    const out: unknown[] = [];
    for (let i = 0; i < 49; i++) {
      const r = i % 7 === 0 ? giftLuckyEgg(board, rng, best, rules) : spawnEggs(board, rng, best, rules, i % 5 === 0 ? 1 : 0);
      board = r.board;
      out.push(r.events);
    }
    for (let i = 0; i < 20; i++) out.push(rescueBoard(randomBoard(200 + i), rules));
    out.push(rng());
    expect(hash(out)).toBe('e19e9b49');
  });

  it('shop shelves, lists and purchases', () => {
    const rng = mulberry32(9);
    const items = shopItems(found, best, rules);
    let board = createBoard(7, 7);
    let coins = 1_000_000;
    const bought = items.map((item) => {
      const r = buy(board, coins, item, rng, best, rules);
      board = r.board;
      coins = r.coins;
      return r.events;
    });
    expect(hash([items, shopShelves(found, best, rules), bought, coins])).toBe('def732b4');
  });

  it('book pages, unlock list and shot looks', () => {
    expect(hash([bookPages(data), bookPages(data, new Set(found)), bookKeys(data), KINDS.map((k) => projectileStyle(k))])).toBe('8f67ecae');
  });
});
