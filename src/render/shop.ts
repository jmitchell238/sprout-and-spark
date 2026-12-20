/**
 * Pure layout of the shop screen (no Phaser, so it can be tested in plain Node): a market stall with big picture cards
 * on wooden shelves, a back button, a coin counter, and page arrows. Everything is at least 110 world units to tap.
 */
import { WORLD_H, type Rect } from './feel';

export const SHOP_CARD_W = 200;
export const SHOP_CARD_H = 240;
const GAP = 30;
const ARROW = 130;
const SIDE = 40;
const GRID_TOP = 250;
const ROW_PITCH = 290;
export const SHOP_ROWS = 3;
const MAX_COLS = 8;

export interface ShopLayout {
  back: Rect;
  /** Center of the coin icon on the plaque, and the plaque itself. */
  coin: { x: number; y: number };
  plaque: Rect;
  /** A pulsing coin-pot hint (shown only when the board is full). */
  jar: Rect;
  prev: Rect;
  next: Rect;
  cols: number;
  rows: number;
  perPage: number;
  pages: number;
  /** Shelf planks, one per row (page-independent). */
  planks: Rect[];
  /** Page dots, left to right. */
  dots: { x: number; y: number }[];
  /** Card rect for an item's index in the shop list (null when the index is out of range). */
  cardFor(itemIndex: number): { page: number; rect: Rect } | null;
}

/** Slot of an item: eggs fill the first row(s); creatures start on a fresh row. */
export function slotOf(itemIndex: number, eggCount: number, cols: number): number {
  return itemIndex < eggCount ? itemIndex : Math.ceil(eggCount / cols) * cols + (itemIndex - eggCount);
}

export function shopLayout(worldW: number, itemCount: number, eggCount: number): ShopLayout {
  const cols = Math.max(1, Math.min(MAX_COLS, Math.floor((worldW - 2 * (SIDE + ARROW + GAP) + GAP) / (SHOP_CARD_W + GAP))));
  const rows = SHOP_ROWS;
  const perPage = cols * rows;
  const lastSlot = itemCount > 0 ? slotOf(itemCount - 1, eggCount, cols) : 0;
  const pages = Math.max(1, Math.floor(lastSlot / perPage) + 1);
  const gridW = cols * SHOP_CARD_W + (cols - 1) * GAP;
  const left = (worldW - gridW) / 2;
  const cardRect = (within: number): Rect => {
    const col = within % cols;
    const row = Math.floor(within / cols);
    return { x: left + col * (SHOP_CARD_W + GAP) + SHOP_CARD_W / 2, y: GRID_TOP + row * ROW_PITCH + SHOP_CARD_H / 2, w: SHOP_CARD_W, h: SHOP_CARD_H };
  };
  const planks: Rect[] = Array.from({ length: rows }, (_, row) => ({
    x: worldW / 2,
    y: GRID_TOP + row * ROW_PITCH + SHOP_CARD_H + 18,
    w: gridW + 60,
    h: 30,
  }));
  const midY = GRID_TOP + (rows * ROW_PITCH - GAP) / 2;
  return {
    back: { x: 85, y: 80, w: 130, h: 130 },
    coin: { x: worldW / 2 - 90, y: 80 },
    plaque: { x: worldW / 2, y: 80, w: 330, h: 100 },
    jar: { x: worldW - 120, y: 85, w: 120, h: 130 },
    prev: { x: SIDE + ARROW / 2, y: midY, w: ARROW, h: ARROW },
    next: { x: worldW - SIDE - ARROW / 2, y: midY, w: ARROW, h: ARROW },
    cols,
    rows,
    perPage,
    pages,
    planks,
    dots: Array.from({ length: pages }, (_, i) => ({ x: worldW / 2 + (i - (pages - 1) / 2) * 44, y: WORLD_H - 50 })),
    cardFor(itemIndex: number) {
      if (itemIndex < 0 || itemIndex >= itemCount) return null;
      const slot = slotOf(itemIndex, eggCount, cols);
      return { page: Math.floor(slot / perPage), rect: cardRect(slot % perPage) };
    },
  };
}
