/**
 * One visit to the shop, as pure data (no Phaser, so it can be tested in plain Node): what has been bought so far, what
 * goes back to the board, which cards changed after a purchase, and the guard against an accidental double tap.
 */
import { advanceRequests } from '../sim/requests';
import type { SaveData } from '../save/types';
import { creaturesMade, updateBest, type Board, type BoardEvent } from '../sim/board';
import { buy, type BuyRefusal, type ShopItem, type ShopRulesAll, type ShopShelves } from '../sim/shop';

/** A second tap on the same card sooner than this is taken as an accident. */
export const DOUBLE_TAP_MS = 250;

export interface Visit {
  /** Always the newest save: every purchase goes into it at once. */
  save: SaveData;
  /** The board the next purchase lands on. */
  board: Board;
  /** The hatch events of every purchase of this visit, in order. */
  events: BoardEvent[];
  /** What was found before the first purchase; null until something is bought. */
  foundBefore: string[] | null;
}

export function startVisit(save: SaveData, board: Board): Visit {
  return { save, board, events: [], foundBefore: null };
}

/** Buy one item. A refusal gives back the same visit. */
export function visitBuy(visit: Visit, item: ShopItem, rng: () => number, rules: ShopRulesAll): { visit: Visit; refused: BuyRefusal | null } {
  const { save } = visit;
  const result = buy(visit.board, save.coins, item, rng, save.best, rules);
  if (result.refused) return { visit, refused: result.refused };
  const found = new Set(save.found);
  for (const made of creaturesMade(result.events)) found.add(`${made.kind}:${made.level}`);
  return {
    visit: {
      save: {
        ...save,
        coins: result.coins,
        board: result.board,
        best: updateBest(save.best, result.events, rules),
        found: [...found],
        // A friend who wished for it gets it in the same save as the purchase.
        requests: advanceRequests(save.requests, { events: result.events }),
      },
      board: result.board,
      events: [...visit.events, ...result.events],
      foundBefore: visit.foundBefore ?? [...save.found],
    },
    refused: null,
  };
}

/** What the board needs to hatch everything bought on this visit, or undefined when nothing was bought. */
export function handOff(visit: Visit): { events: BoardEvent[]; foundBefore: string[] } | undefined {
  return visit.foundBefore === null ? undefined : { events: visit.events, foundBefore: visit.foundBefore };
}

/** Says whether a tap on card `key` at time `now` (ms) counts. Only the same card is held back. */
export function doubleTapGuard(ms: number = DOUBLE_TAP_MS): (key: string, now: number) => boolean {
  const last = new Map<string, number>();
  return (key, now) => {
    const before = last.get(key);
    if (before !== undefined && now - before < ms) return false;
    last.set(key, now);
    return true;
  };
}

export interface CardState {
  /** "egg:fire" or "fire:3". */
  key: string;
  item: ShopItem;
  /** Only for an egg: the level it hatches at without luck. */
  hatchLevel?: number;
  affordable: boolean;
}

export function cardKey(item: ShopItem): string {
  return item.type === 'egg' ? `egg:${item.element}` : `${item.kind}:${item.level}`;
}

/** Every card on the shelves: each element shelf (egg first), then the mixes. */
export function cardStates(shelves: ShopShelves, coins: number): CardState[] {
  const card = (item: ShopItem, hatchLevel?: number): CardState => ({ key: cardKey(item), item, affordable: coins >= item.price, ...(hatchLevel === undefined ? {} : { hatchLevel }) });
  return [
    ...shelves.elements.flatMap((shelf) => [card(shelf.egg, shelf.hatchLevel), ...shelf.creatures.map((c) => card({ type: 'creature', ...c }))]),
    ...shelves.mixes.map((m) => card({ type: 'creature', ...m })),
  ];
}

/** The characters down the side: every element, then each mix this world has that has been found at any level. */
export function shopTabKinds(found: readonly string[], rules: ShopRulesAll): string[] {
  const made = new Set(found.map((key) => key.split(':')[0]));
  return [...rules.egg.elements.map((e) => e.id), ...rules.mixes.map((m) => m.result).filter((kind) => made.has(kind))];
}

export interface ShopSlot {
  /** Where it stands in the grid: 0 is the egg, then the level number, so a level is in the same place on every tab. */
  slot: number;
  /** Null for the egg. */
  level: number | null;
  /** The card to buy, or null when this level is not for sale. */
  state: CardState | null;
  /** He has made this one before (it can be shown even when it is not for sale). */
  found: boolean;
}

/** Everything on one character's tab: its egg (elements only), then every level. */
export function shopSlots(kind: string, states: readonly CardState[], found: readonly string[], rules: ShopRulesAll): ShopSlot[] {
  const cards = new Map(states.map((c) => [c.key, c]));
  const made = new Set(found);
  const slots: ShopSlot[] = [];
  const egg = cards.get(`egg:${kind}`);
  if (egg) slots.push({ slot: 0, level: null, state: egg, found: true });
  for (let level = 1; level <= rules.maxLevel; level++) {
    const key = `${kind}:${level}`;
    slots.push({ slot: level, level, state: cards.get(key) ?? null, found: made.has(key) });
  }
  return slots;
}
