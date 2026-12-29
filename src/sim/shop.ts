/**
 * The market stall. Pure: no Phaser, no DOM, no clock, no Math.random (randomness comes in as `rng`).
 * Everything is priced like a creature: `creatureMultiplier` times the sell price of what it is. An element egg costs as
 * much as the creature it would normally hatch (no lucky bonus). Champions are not sold.
 */
import { eggLevel, sellPrice, type BestLevels, type Board, type BoardEvent, type Piece, type Rules, type SellRules } from './board';

/** The shop numbers (from data/shop.json). */
export interface ShopRules {
  creatureMultiplier: number;
}

export type ShopRulesAll = Rules & { sell: SellRules; shop: ShopRules };

export type ShopItem =
  | { type: 'egg'; element: string; price: number }
  | { type: 'creature'; kind: string; level: number; price: number };

export type BuyRefusal = 'poor' | 'full';

export interface BuyResult {
  board: Board;
  coins: number;
  events: BoardEvent[];
  /** Null when the purchase went through; otherwise why nothing changed. */
  refused: BuyRefusal | null;
}

/** Coins a found creature costs in the shop. */
export function creaturePrice(kind: string, level: number, rules: ShopRulesAll): number {
  return Math.round(rules.shop.creatureMultiplier * sellPrice({ kind, level }, rules));
}

/** True when `kind` is an element or a mix result the game knows. */
function knownKind(kind: string, rules: Rules): boolean {
  return rules.egg.elements.some((e) => e.id === kind) || rules.mixes.some((m) => m.result === kind);
}

/**
 * For sale only well below what he has made in THIS world (James, 2026-12-29: the shop let him buy level 10s of creatures
 * found on earlier maps and beat a new one in minutes). An element: two levels under his best of it here. A mix: one level
 * under the lower best of its two elements.
 */
export function forSale(kind: string, level: number, best: BestLevels, rules: Rules): boolean {
  const mix = rules.mixes.find((m) => m.result === kind);
  if (!mix) return level <= (best[kind] ?? 1) - 2;
  return level <= Math.min(best[mix.a] ?? 1, best[mix.b] ?? 1) - 1;
}

/** The found "kind:level" keys that are for sale now: hand these to `shopShelves`. */
export function forSaleKeys(found: readonly string[], best: BestLevels, rules: Rules): string[] {
  return found.filter((key) => {
    const [kind, level] = key.split(':');
    return forSale(kind!, Number(level), best, rules);
  });
}

/**
 * Everything on the shelves: one egg per element (in the game's element order), each priced as the creature it would
 * normally hatch from `best` (level 1 when the element is missing), then one creature per found "kind:level", cheapest
 * first (ties: lower level, then name). Unreadable or unknown entries are skipped.
 */
export function shopItems(found: readonly string[], best: BestLevels, rules: ShopRulesAll): ShopItem[] {
  const items: ShopItem[] = rules.egg.elements.map((e) => ({
    type: 'egg',
    element: e.id,
    price: creaturePrice(e.id, eggLevel(e.id, best, rules, false), rules),
  }));
  const seen = new Set<string>();
  const creatures: Extract<ShopItem, { type: 'creature' }>[] = [];
  for (const key of found) {
    const m = /^([a-z0-9_]+):(\d+)$/.exec(key);
    if (!m || seen.has(key)) continue;
    const kind = m[1]!;
    const level = Number(m[2]);
    if (level < 1 || level > rules.maxLevel || !knownKind(kind, rules)) continue;
    seen.add(key);
    creatures.push({ type: 'creature', kind, level, price: creaturePrice(kind, level, rules) });
  }
  creatures.sort((a, b) => a.price - b.price || a.level - b.level || a.kind.localeCompare(b.kind));
  return [...items, ...creatures];
}

/**
 * Buy an item. It lands in the first empty cell (row-major) as a 'hatch' event, so the board animates it like an egg.
 * An egg hatches at the normal egg level for its element, with the usual lucky roll (a lucky hatch can come out one
 * level higher than the level its price was based on). Too few coins ('poor') or no empty
 * cell ('full') gives the same board and coins back with no events.
 */
export function buy(board: Board, coins: number, item: ShopItem, rng: () => number, best: BestLevels, rules: ShopRulesAll): BuyResult {
  if (coins < item.price) return { board, coins, events: [], refused: 'poor' };
  const index = board.cells.findIndex((c) => c === null);
  if (index < 0) return { board, coins, events: [], refused: 'full' };
  let piece: Piece;
  let lucky = false;
  if (item.type === 'egg') {
    lucky = rng() < rules.egg.luckyChance;
    piece = { kind: item.element, level: eggLevel(item.element, best, rules, lucky) };
    if (lucky) piece.lucky = true;
  } else {
    piece = { kind: item.kind, level: item.level };
  }
  const cells = board.cells.slice();
  cells[index] = piece;
  return {
    board: { ...board, cells },
    coins: coins - item.price,
    events: [{ type: 'hatch', index, kind: piece.kind, level: piece.level, lucky }],
    refused: null,
  };
}

export interface ShopCreature {
  kind: string;
  level: number;
  price: number;
}

export interface ShopEggShelf {
  element: string;
  /** The egg for this element (priced as the creature it hatches). */
  egg: Extract<ShopItem, { type: 'egg' }>;
  /** The level the egg hatches at without luck (shown as a small picture and number on the egg). */
  hatchLevel: number;
  /** Every found creature of this element, level 1 upward. */
  creatures: ShopCreature[];
}

export interface ShopShelves {
  /** One shelf per element, in the game's element order. */
  elements: ShopEggShelf[];
  /** Found mixes, in the order of the mix rules, then by level. */
  mixes: ShopCreature[];
}

/**
 * The shop grouped for the shelves: one shelf per element (egg first, then each found level, up from 1), and one shelf
 * of found mixes. Same rules as `shopItems`: only found creatures, junk and unknown kinds skipped, no duplicates.
 */
export function shopShelves(found: readonly string[], best: BestLevels, rules: ShopRulesAll): ShopShelves {
  const creatures = shopItems(found, best, rules).filter((i): i is Extract<ShopItem, { type: 'creature' }> => i.type === 'creature');
  const elements: ShopEggShelf[] = rules.egg.elements.map((e) => {
    const hatchLevel = eggLevel(e.id, best, rules, false);
    return {
      element: e.id,
      egg: { type: 'egg', element: e.id, price: creaturePrice(e.id, hatchLevel, rules) },
      hatchLevel,
      creatures: creatures.filter((c) => c.kind === e.id).map((c) => ({ kind: c.kind, level: c.level, price: c.price })).sort((a, b) => a.level - b.level),
    };
  });
  const mixOrder = (kind: string): number => rules.mixes.findIndex((m) => m.result === kind);
  const mixes = creatures
    .filter((c) => !rules.egg.elements.some((e) => e.id === c.kind))
    .map((c) => ({ kind: c.kind, level: c.level, price: c.price }))
    .sort((a, b) => mixOrder(a.kind) - mixOrder(b.kind) || a.level - b.level);
  return { elements, mixes };
}
