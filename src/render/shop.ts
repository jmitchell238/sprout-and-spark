/**
 * Pure layout of the shop screen (no Phaser, so it can be tested in plain Node). Nothing scrolls: the characters are big
 * pictures down the left (two columns), and the chosen one's egg and ten levels fill a grid of four by three on the right.
 * Behind them is the painted market stall (`bg/shop.jpg`, 1600 x 900), drawn at full world height and centered.
 */
import { WORLD_H, type Rect } from './feel';

/** The painted stall picture, in its own pixels. */
export const SHOP_BG_W = 1600;
export const SHOP_BG_H = 900;

/** Room for four elements and six mixes. */
export const SHOP_TABS = 10;
/** The egg and levels 1 to 10. */
export const SHOP_SLOTS = 11;

const TOP = 172;
const BOTTOM = 1186;
const EDGE = 20;
const TAB_COLS = 2;
const TAB_W = 180;
const TAB_GAP = 10;
const SPLIT = 24;
const COLS = 4;
const ROWS = 3;
const GAP = 12;
const CELL_MAX_W = 340;

export interface ShopLayout {
  /** Scale of the painted picture and where its left edge lands (can be negative: the sides are cropped). */
  scale: number;
  bgLeft: number;
  back: Rect;
  coin: { x: number; y: number };
  plaque: Rect;
  jar: Rect;
  /** Tap rect of character tab `i` (0 to SHOP_TABS - 1), left to right then down. */
  tabRect(i: number): Rect;
  /** Tap rect of slot `slot` of the chosen character: 0 is the egg, 1 to 10 are its levels. */
  slotRect(slot: number): Rect;
  /** Size of the picture on a slot, and on a tab. */
  pic: number;
  tabPic: number;
}

export function shopLayout(worldW: number): ShopLayout {
  const scale = WORLD_H / SHOP_BG_H;
  const tabsW = TAB_COLS * TAB_W + (TAB_COLS - 1) * TAB_GAP;
  const tabRows = SHOP_TABS / TAB_COLS;
  const tabH = Math.floor((BOTTOM - TOP - (tabRows - 1) * TAB_GAP) / tabRows);
  const cellW = Math.min(CELL_MAX_W, Math.floor((worldW - 2 * EDGE - tabsW - SPLIT - (COLS - 1) * GAP) / COLS));
  const cellH = Math.floor((BOTTOM - TOP - (ROWS - 1) * GAP) / ROWS);
  const left = (worldW - (tabsW + SPLIT + COLS * cellW + (COLS - 1) * GAP)) / 2;
  const gridLeft = left + tabsW + SPLIT;
  const at = (x: number, w: number, h: number, gap: number, col: number, row: number): Rect => ({
    x: x + col * (w + gap) + w / 2,
    y: TOP + row * (h + gap) + h / 2,
    w,
    h,
  });
  return {
    scale,
    bgLeft: (worldW - SHOP_BG_W * scale) / 2,
    back: { x: 85, y: 80, w: 130, h: 130 },
    coin: { x: worldW / 2 - 90, y: 80 },
    plaque: { x: worldW / 2, y: 80, w: 330, h: 100 },
    jar: { x: worldW - 120, y: 85, w: 120, h: 130 },
    tabRect: (i) => at(left, TAB_W, tabH, TAB_GAP, i % TAB_COLS, Math.floor(i / TAB_COLS)),
    slotRect: (slot) => at(gridLeft, cellW, cellH, GAP, slot % COLS, Math.floor(slot / COLS)),
    pic: Math.min(cellW - 50, cellH - 100),
    tabPic: Math.min(TAB_W, tabH) - 30,
  };
}
