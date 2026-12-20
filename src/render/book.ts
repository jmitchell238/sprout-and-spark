/**
 * Pure model and layout of the collection book (no Phaser, so it can be tested in plain Node).
 * Five pages: one per element (levels 1..max), then one for the hybrids (one slot per hybrid kind).
 */
import type { GameData } from '../data/schema';
import type { Rect } from './feel';

export interface BookCreature {
  kind: string;
  level: number;
}

/** How a slot's creature is made, as pictures only: from an egg, or by merging/mixing two creatures. */
export type BookRecipe = { type: 'egg' } | { type: 'pair'; left: BookCreature; right: BookCreature };

export interface BookSlot {
  /** The creature shown in the slot (a hybrid is shown at level 2, the level a mix makes). */
  kind: string;
  level: number;
  /** A hybrid slot counts as found when ANY level of that hybrid was made. */
  hybrid: boolean;
  /** True when a graduation can earn this slot a champion badge: the top level of an element, or any hybrid slot. */
  top: boolean;
  recipe: BookRecipe;
}

export interface BookPage {
  id: string;
  /** The creature drawn on this page's tab. */
  tab: BookCreature;
  cols: number;
  rows: number;
  slots: BookSlot[];
}

export const HYBRID_PAGE_LEVEL = 2;

/** The five pages in order: each element in data order (fire, water, earth, air), then the hybrids. */
export function bookPages(data: GameData): BookPage[] {
  const max = data.elements.maxLevel;
  const pages: BookPage[] = data.elements.elements.map((e) => ({
    id: e.id,
    tab: { kind: e.id, level: 1 },
    cols: 5,
    rows: 2,
    slots: Array.from({ length: max }, (_, i): BookSlot => {
      const level = i + 1;
      return {
        kind: e.id,
        level,
        hybrid: false,
        top: level === max,
        recipe: level === 1 ? { type: 'egg' } : { type: 'pair', left: { kind: e.id, level: level - 1 }, right: { kind: e.id, level: level - 1 } },
      };
    }),
  }));
  const hybrids = data.mixes.mixes;
  pages.push({
    id: 'hybrids',
    tab: { kind: hybrids[0]?.result ?? 'steam', level: HYBRID_PAGE_LEVEL },
    cols: 3,
    rows: 2,
    slots: hybrids.map(
      (m): BookSlot => ({
        kind: m.result,
        level: HYBRID_PAGE_LEVEL,
        hybrid: true,
        top: true,
        recipe: { type: 'pair', left: { kind: m.a, level: 1 }, right: { kind: m.b, level: 1 } },
      }),
    ),
  });
  return pages;
}

/** True when the creature in this slot has been made. `found` holds "kind:level" keys. */
export function slotFound(slot: BookSlot, found: ReadonlySet<string>): boolean {
  if (!slot.hybrid) return found.has(`${slot.kind}:${slot.level}`);
  const prefix = `${slot.kind}:`;
  for (const key of found) if (key.startsWith(prefix)) return true;
  return false;
}

/** The level to draw in a found slot: a hybrid slot shows the highest level of that hybrid found; others show their own level. */
export function slotDisplayLevel(slot: BookSlot, found: ReadonlySet<string>): number {
  if (!slot.hybrid) return slot.level;
  const prefix = `${slot.kind}:`;
  let best = 0;
  for (const key of found) {
    if (!key.startsWith(prefix)) continue;
    const n = Number(key.slice(prefix.length));
    if (Number.isInteger(n) && n > best) best = n;
  }
  return best > 0 ? best : slot.level;
}

/** True when this slot shows the gold champion badge: its kind graduated and the slot is a top slot (level 10 or a hybrid). */
export function slotChampion(slot: BookSlot, champions: ReadonlySet<string> | readonly string[]): boolean {
  if (!slot.top) return false;
  return Array.isArray(champions) ? champions.includes(slot.kind) : (champions as ReadonlySet<string>).has(slot.kind);
}

export function pageProgress(page: BookPage, found: ReadonlySet<string>): { found: number; total: number } {
  return { found: page.slots.filter((s) => slotFound(s, found)).length, total: page.slots.length };
}

// ---------------------------------------------------------------- layout

export const BOOK_BUTTON = 130;
export const BOOK_TAB_SPACING = 170;
const TOP_Y = 90;
const GRID_TOP = 210;
const GRID_BOTTOM = 1130;
const MARGIN = 60;
const ARROW_W = 44;
const ARROW_H = 32;
const ARROW_GAP = 14;
const ART_MAX = 230;
const ICON_MAX = 86;

export interface BookSlotLayout {
  /** The creature picture; also the tap target. */
  art: Rect;
  /** A small arrow between the recipe and the picture. */
  arrow: Rect;
  /** The row of recipe pictures (two icons and a plus, or one egg). */
  recipe: Rect;
}

export interface BookLayout {
  back: Rect;
  tabs: Rect[];
  /** Star and "found/total" for the current page, top-right. */
  progress: Rect;
  slots: BookSlotLayout[];
  /** Side of one recipe picture, and the width of the plus sign between two. */
  icon: number;
  plus: number;
  /** Gap between the two recipe pictures and the plus. */
  iconGap: number;
}

/** Everything's place for a world `worldW` wide (1200 high), a page with `tabCount` tabs and `slotCount` slots in `cols` x `rows`. */
export function bookLayout(worldW: number, tabCount: number, slotCount: number, cols: number, rows: number): BookLayout {
  const back: Rect = { x: 85, y: 80, w: BOOK_BUTTON, h: BOOK_BUTTON };
  const tabs: Rect[] = Array.from({ length: tabCount }, (_, i) => ({
    x: worldW / 2 + (i - (tabCount - 1) / 2) * BOOK_TAB_SPACING,
    y: TOP_Y,
    w: BOOK_BUTTON,
    h: BOOK_BUTTON,
  }));
  const progress: Rect = { x: worldW - MARGIN - 110, y: TOP_Y, w: 220, h: 100 };
  const cellW = Math.min(cols >= 5 ? 300 : 400, (worldW - 2 * MARGIN) / cols);
  const cellH = (GRID_BOTTOM - GRID_TOP) / rows;
  const icon = Math.floor(Math.min(ICON_MAX, cellW * 0.3));
  const plus = Math.round(icon * 0.5);
  const iconGap = 8;
  const art = Math.floor(Math.min(cellW * 0.74, cellH * 0.5, ART_MAX));
  const contentH = art + ARROW_GAP + ARROW_H + ARROW_GAP + icon;
  const left = (worldW - cellW * cols) / 2;
  const slots: BookSlotLayout[] = [];
  for (let i = 0; i < slotCount; i++) {
    const cx = left + (i % cols) * cellW + cellW / 2;
    const top = GRID_TOP + Math.floor(i / cols) * cellH + (cellH - contentH) / 2;
    slots.push({
      art: { x: cx, y: top + art / 2, w: art, h: art },
      arrow: { x: cx, y: top + art + ARROW_GAP + ARROW_H / 2, w: ARROW_W, h: ARROW_H },
      recipe: { x: cx, y: top + art + 2 * ARROW_GAP + ARROW_H + icon / 2, w: 2 * icon + plus + 2 * iconGap, h: icon },
    });
  }
  return { back, tabs, progress, slots, icon, plus, iconGap };
}
