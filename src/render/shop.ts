/**
 * Pure layout of the shop screen (no Phaser, so it can be tested in plain Node). The painted market stall
 * (`bg/shop.jpg`, 1600 x 900) has five wooden shelves; the picture is drawn at full world height (a scale of
 * WORLD_H / 900), centered, so the shelves are always at the same heights. Items are placed from where the painted shelves
 * really land in the world: four element shelves (the egg, then levels 1 to 10) and a bottom shelf for mixes, which
 * alone can be paged with two arrows. Everything is at least 110 world units to tap.
 */
import { WORLD_H, type Rect } from './feel';

/** The painted stall picture, in its own pixels. */
export const SHOP_BG_W = 1600;
export const SHOP_BG_H = 900;
/** Top surface of each shelf in the picture (where items stand), top to bottom. */
export const SHELF_Y_PX = [218, 355, 493, 633, 775] as const;
/** The painted shelves run from here to here across the picture. */
export const SHELF_X_PX = { left: 180, right: 1415 } as const;
/** The front face of a shelf plank is about this tall in the picture (the price tags sit on it). */
const PLANK_PX = 42;

/** An element shelf holds the egg plus levels 1 to 10. */
export const SHELF_SLOTS = 11;
const EDGE = 20;
const PAD = 12;
const SLOT_GAP = 6;
const ARROW = 120;
const ITEM_H_TRIM = 14;
export const SHOP_ROWS = 5;

export interface ShopLayout {
  /** Scale of the painted picture and where its left edge lands (can be negative: the sides are cropped). */
  scale: number;
  bgLeft: number;
  back: Rect;
  coin: { x: number; y: number };
  plaque: Rect;
  jar: Rect;
  /** World y of each shelf's top surface, and the visible painted span items must stay inside. */
  shelfY: number[];
  span: { left: number; right: number };
  /** Width of one slot, and the item tap target size (rect w = slotW - gap). */
  slotW: number;
  itemH: number;
  /** Size of the picture box on an item. */
  pic: number;
  /** Local y (from the item rect's centre) of the picture's centre and of the price tag. */
  picDy: number;
  priceDy: number;
  /** Tap rect of slot `slot` (0 = the egg) on element shelf `shelf` (0 to 3). */
  elementRect(shelf: number, slot: number): Rect;
  /** True when the mix shelf has more than fit and shows arrows. */
  mixPaged: boolean;
  mixPerPage: number;
  mixPages: number;
  mixPrev: Rect;
  mixNext: Rect;
  /** Tap rect of the `i`th mix on the current page (0 to mixPerPage - 1). */
  mixRect(i: number): Rect;
}

export function shopLayout(worldW: number, mixCount: number): ShopLayout {
  const scale = WORLD_H / SHOP_BG_H;
  const bgLeft = (worldW - SHOP_BG_W * scale) / 2;
  const shelfY = SHELF_Y_PX.map((y) => y * scale);
  const span = {
    left: Math.max(bgLeft + SHELF_X_PX.left * scale, EDGE) + PAD,
    right: Math.min(bgLeft + SHELF_X_PX.right * scale, worldW - EDGE) - PAD,
  };
  const slotW = (span.right - span.left) / SHELF_SLOTS;
  const rectW = slotW - SLOT_GAP;
  const gapPx = Math.min(...SHELF_Y_PX.slice(1).map((y, i) => y - SHELF_Y_PX[i]!));
  const itemH = Math.floor(gapPx * scale - ITEM_H_TRIM);
  const plank = PLANK_PX * scale;
  const pic = Math.floor(Math.min(rectW - 6, itemH - plank - 6));
  const rectAt = (cx: number, shelf: number, w: number, h: number): Rect => ({ x: cx, y: shelfY[shelf]! + plank - itemH / 2 + (itemH - h) / 2, w, h });
  const mixPaged = mixCount > SHELF_SLOTS;
  const mixLeft = mixPaged ? span.left + ARROW + SLOT_GAP : span.left;
  const mixRight = mixPaged ? span.right - ARROW - SLOT_GAP : span.right;
  const mixPerPage = Math.max(1, Math.floor((mixRight - mixLeft) / slotW));
  const mixPages = Math.max(1, Math.ceil(mixCount / (mixPaged ? mixPerPage : SHELF_SLOTS)));
  const arrowY = shelfY[4]! + plank - itemH / 2;
  const rect = (cx: number, shelf: number): Rect => rectAt(cx, shelf, rectW, itemH);
  return {
    scale,
    bgLeft,
    back: { x: 85, y: 80, w: 130, h: 130 },
    coin: { x: worldW / 2 - 90, y: 80 },
    plaque: { x: worldW / 2, y: 80, w: 330, h: 100 },
    jar: { x: worldW - 120, y: 85, w: 120, h: 130 },
    shelfY,
    span,
    slotW,
    itemH,
    pic,
    picDy: shelfY[0]! + 10 - pic / 2 - (shelfY[0]! + plank - itemH / 2),
    priceDy: 28 * scale - plank + itemH / 2,
    elementRect: (shelf, slot) => rect(span.left + (slot + 0.5) * slotW, shelf),
    mixPaged,
    mixPerPage,
    mixPages,
    mixPrev: { x: span.left + ARROW / 2, y: arrowY, w: ARROW, h: ARROW },
    mixNext: { x: span.right - ARROW / 2, y: arrowY, w: ARROW, h: ARROW },
    mixRect: (i) => rect(mixLeft + (i + 0.5) * slotW, 4),
  };
}
