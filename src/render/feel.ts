/**
 * Pure helpers for the merge board's feel. No Phaser, no DOM: only maths on plain values, so Vitest can test them.
 */
import type { BoardEvent } from '../sim/board';
import type { FightEvent } from '../sim/fight';

export interface GridBox {
  /** Left edge of the area the grid is centered in. */
  left: number;
  top: number;
  maxW: number;
  maxH: number;
  /** Biggest a cell may be. */
  cellMax: number;
}

export interface GridLayout {
  cols: number;
  rows: number;
  /** Cell side length in world units. */
  cell: number;
  /** Left edge of the first column. */
  left: number;
  top: number;
}

export function gridLayout(cols: number, rows: number, box: GridBox): GridLayout {
  const cell = Math.min(box.cellMax, Math.floor(box.maxW / cols), Math.floor(box.maxH / rows));
  return { cols, rows, cell, left: box.left + (box.maxW - cell * cols) / 2, top: box.top };
}

/** Center of a cell in world units. */
export function cellCenter(layout: GridLayout, index: number): { x: number; y: number } {
  return {
    x: layout.left + (index % layout.cols) * layout.cell + layout.cell / 2,
    y: layout.top + Math.floor(index / layout.cols) * layout.cell + layout.cell / 2,
  };
}

/** Which cell a world point is over, or null when it is outside the grid. */
export function cellAtPoint(layout: GridLayout, x: number, y: number): number | null {
  const col = Math.floor((x - layout.left) / layout.cell);
  const row = Math.floor((y - layout.top) / layout.cell);
  if (x < layout.left || y < layout.top || col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return null;
  return row * layout.cols + col;
}

/** True once a finger has moved far enough from where it went down to count as a drag, not a tap. */
export function exceedsDragThreshold(dx: number, dy: number, threshold: number): boolean {
  return dx * dx + dy * dy > threshold * threshold;
}

export type AnimStep =
  /** An egg hatches in a cell. `order` is its place among the hatches (for a small stagger). */
  | { type: 'hatch'; index: number; kind: string; level: number; lucky: boolean; order: number }
  /** The creature at `from` hops onto the one at `to`; the result (`kind`, `level`) appears at `to`. */
  /** A stuck board was rescued: the creature at `index` poofs into `kind`/`level` (or just vanishes when `cleared`). */
  | { type: 'rescue'; index: number; kind: string; level: number; cleared: boolean }
  /** Two identical top-level creatures become a champion: both fly together at `to`, a gold burst, one champion stays there; `from` is empty. */
  | { type: 'champion'; from: number; to: number; kind: string; level: number }
  /** A secret monster appears at `to`, made from `a` (at `from`) and `b`; `from` is empty. */
  | { type: 'secret'; from: number; to: number; a: string; b: string; kind: string; level: number; mega?: number }
  /** The giant at `to` eats the champion (`eaten`); `from` is empty, whichever of the two was dragged. */
  | { type: 'mega'; from: number; to: number; kind: string; level: number; mega: number; eaten: string }
  | { type: 'hop'; from: number; to: number; kind: string; level: number; mix: boolean; parents: [string, string] | null; chain: boolean; skipTravel: boolean };

/**
 * Turn the sim's events into an ordered list of animation steps. Merges, chains and mixes become one hop each, in
 * the order they happened. With `draggedFrom`, the first hop that starts there skips the travel (the piece is
 * already under the finger at the destination) and only does the landing.
 */
export function planAnimation(events: BoardEvent[], draggedFrom: number | null = null): AnimStep[] {
  const steps: AnimStep[] = [];
  let hatches = 0;
  let dragUsed = false;
  for (const ev of events) {
    if (ev.type === 'hatch') {
      steps.push({ type: 'hatch', index: ev.index, kind: ev.kind, level: ev.level, lucky: ev.lucky, order: hatches++ });
      continue;
    }
    if (ev.type === 'rescue') {
      steps.push({ type: 'rescue', index: ev.index, kind: ev.kind, level: ev.level, cleared: ev.cleared });
      continue;
    }
    if (ev.type === 'move' || ev.type === 'sell') continue; // a plain move is animated by the board scene itself
    if (ev.type === 'champion') {
      steps.push({ type: 'champion', from: ev.from, to: ev.to, kind: ev.kind, level: ev.level });
      continue;
    }
    if (ev.type === 'secret') {
      steps.push({ type: 'secret', from: ev.from, to: ev.to, a: ev.a, b: ev.b, kind: ev.kind, level: ev.level, ...(ev.mega !== undefined ? { mega: ev.mega } : {}) });
      continue;
    }
    if (ev.type === 'mega') {
      steps.push({ type: 'mega', from: ev.from, to: ev.to, kind: ev.kind, level: ev.level, mega: ev.mega, eaten: ev.eaten });
      continue;
    }
    const skipTravel = !dragUsed && draggedFrom !== null && ev.from === draggedFrom;
    if (skipTravel) dragUsed = true;
    steps.push({
      type: 'hop',
      from: ev.from,
      to: ev.to,
      kind: ev.kind,
      level: ev.level,
      mix: ev.type === 'mix',
      parents: ev.type === 'mix' ? [ev.a, ev.b] : null,
      chain: ev.type === 'merge' && ev.chain,
      skipTravel,
    });
  }
  return steps;
}

// Timing (milliseconds). Feel numbers, not balance.
export const HOP_FIRST_MS = 200;
export const HOP_CHAIN_MS = 150;
export const HOP_MIX_MS = 300; // a mix hop holds long enough to show the swirl
export const LAND_POP_MS = 150; // the squash-pop after the last hop
export const CHAIN_BUDGET_MS = 1400; // hops plus the last pop never take longer than this
export const HOP_MIN_MS = 60;

/**
 * How long each hop of one action takes. Normally the first hop is 200 ms and each chain hop 150 ms (`bases` can
 * override, e.g. a longer mix hop). When the total would pass the budget every hop is shortened evenly, but never
 * below 60 ms; if even that is too long the budget wins and they shrink further.
 */
export function stepDurations(count: number, bases?: (number | undefined)[]): number[] {
  const base = Array.from({ length: count }, (_, i) => bases?.[i] ?? (i === 0 ? HOP_FIRST_MS : HOP_CHAIN_MS));
  const avail = CHAIN_BUDGET_MS - LAND_POP_MS;
  const sum = base.reduce((a, b) => a + b, 0);
  if (sum <= avail) return base;
  const scale = avail / sum;
  const scaled = base.map((b) => b * scale);
  const floored = scaled.map((b) => Math.max(HOP_MIN_MS, b));
  const flooredSum = floored.reduce((a, b) => a + b, 0);
  return flooredSum <= avail ? floored : scaled;
}

// Egg hatch timing (milliseconds). Each egg drops in, wobbles, cracks, then the creature pops out.
export const EGG_DROP_MS = 160;
export const EGG_WOBBLE_MS = 200;
export const EGG_CRACK_MS = 140;
export const EGG_POP_MS = 220;
export const EGG_STAGGER_MS = 40;
export const HATCH_BUDGET_MS = 1400; // the whole hatch (last egg's pop included) never takes longer than this

export interface HatchTiming {
  /** When this egg starts dropping, from the start of the press. */
  delay: number;
  drop: number;
  wobble: number;
  crack: number;
  /** The creature pops out after the crack. */
  pop: number;
  /** Delay plus every phase: when this egg is completely done. */
  end: number;
}

/**
 * Timing of every egg in one press, in event order (egg 0 starts first). The stagger is 40 ms, shortened for big
 * boards so the last egg is always done within HATCH_BUDGET_MS.
 */
export function hatchTimings(count: number): HatchTiming[] {
  const each = EGG_DROP_MS + EGG_WOBBLE_MS + EGG_CRACK_MS + EGG_POP_MS;
  const stagger = count > 1 ? Math.min(EGG_STAGGER_MS, Math.max(0, (HATCH_BUDGET_MS - each) / (count - 1))) : 0;
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({
    delay: i * stagger,
    drop: EGG_DROP_MS,
    wobble: EGG_WOBBLE_MS,
    crack: EGG_CRACK_MS,
    pop: EGG_POP_MS,
    end: i * stagger + each,
  }));
}

/** The two parent element ids of a hybrid creature id, from mixes.json, or null for anything else. */
export function hybridParents(mixes: { a: string; b: string; result: string }[], id: string): [string, string] | null {
  const m = mixes.find((x) => x.result === id);
  return m ? [m.a, m.b] : null;
}

/** A little extra squash on later bounces of a chain, so the chain feels like it builds up. */
export function chainSquashBoost(chainIndex: number): number {
  return 0.03 * Math.min(Math.max(chainIndex, 0), 5);
}

// ---------------------------------------------------------------- creature reveal

export interface FoundCreature {
  kind: string;
  level: number;
  /** The board cell where it first showed up (the reveal grows out of there). */
  index: number;
}

/** Most creatures one reveal shows side by side. */
export const REVEAL_MAX = 6;
/** The whole reveal never lasts longer than this, and a tap skips it. */
export const REVEAL_MS = 1500;
export const REVEAL_GROW_MS = 450;
export const REVEAL_BOUNCE_MS = 450;
export const REVEAL_SHRINK_MS = 350;

/**
 * The creatures an action made that the player has never made before, in event order, each once. A rescue that only
 * cleared a cell made nothing. `found` holds "kind:level" keys and is not changed.
 */
export function newlyFound(events: BoardEvent[], found: ReadonlySet<string>): FoundCreature[] {
  const out: FoundCreature[] = [];
  const seen = new Set<string>();
  for (const ev of events) {
    if (ev.type === 'move' || ev.type === 'sell' || ev.type === 'champion' || ev.type === 'mega' || (ev.type === 'rescue' && ev.cleared)) continue;
    const key = `${ev.kind}:${ev.level}`;
    if (found.has(key) || seen.has(key)) continue;
    seen.add(key);
    const index = ev.type === 'hatch' || ev.type === 'rescue' ? ev.index : ev.to;
    out.push({ kind: ev.kind, level: ev.level, index });
  }
  return out;
}

/** Centers and picture size for `count` creatures shown in one row in the middle of the screen (at most REVEAL_MAX). */
export function revealLayout(count: number, worldW: number, worldH: number): { size: number; points: { x: number; y: number }[] } {
  const n = Math.max(0, Math.min(count, REVEAL_MAX));
  if (n === 0) return { size: 0, points: [] };
  const size = Math.floor(Math.min(520, worldH * 0.5, (worldW * 0.9) / (n * 1.1)));
  const spacing = size * 1.1;
  const points = Array.from({ length: n }, (_, i) => ({ x: worldW / 2 + (i - (n - 1) / 2) * spacing, y: worldH / 2 }));
  return { size, points };
}

// ---------------------------------------------------------------- wide-screen layout

export const WORLD_H = 1200;
export const WORLD_W_MIN = 1600;
export const WORLD_W_MAX = 2800;

/** World width that matches the screen shape: the height stays 1200, the width grows for wide screens (1600 to 2800). */
export function worldWidthFor(screenW: number, screenH: number): number {
  if (!(screenW > 0) || !(screenH > 0)) return WORLD_W_MIN;
  const w = Math.round((WORLD_H * screenW) / screenH);
  return Math.min(WORLD_W_MAX, Math.max(WORLD_W_MIN, w));
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardLayout {
  grid: GridLayout;
  /** Egg button: center and tap size. */
  egg: Rect;
  /** Sword button: center and tap size. It sits above the egg in the right column. */
  sword: Rect;
  /** The painted straw nest under the egg: center and drawn width (height follows the picture's shape). */
  nest: Rect;
  /** The three friends who ask, top to bottom, in their own strip left of the board's frame. Each is one tap target. */
  friends: Rect[];
  /** The strength tug-of-war shelf at the top, right of the ribbon. */
  tug: TugLayout;
  /** The player's face button, top-left: center and tap size (at least 110). */
  face: Rect;
  /** Center of the star total icon (just right of the face button); the number sits to its right. */
  starX: number;
  starY: number;
  /** Center of the gold coin icon (right of the star total); the number sits to its right. */
  coinX: number;
  coinY: number;
  /** The coin jar: a drop target beside the right column (center and size, at least 110 tall and wide). */
  jar: Rect;
  /** The book button, top bar between the star total and the enemy row: center and tap size (at least 110). */
  book: Rect;
  /** The map button, top bar just right of the book button (at least 110). */
  map: Rect;
  /** The shop button (market stall): in the jar's column, just above the coin jar (at least 110). */
  shop: Rect;
  /** The settings gear button: in the jar's column, above the shop button (the version tag no longer sits on the board; it lives on the title screen). At least 110. */
  gear: Rect;
  /** The daily gift (only shown when one is waiting): standing on free meadow right of the board (at least 150 tall). */
  gift: Rect;
  /** Open ground at the bottom right, under the nest and the pot: the baby giants stand here. */
  babies: Rect;
}

/**
 * The ribbon picture (ui/ribbon.png, 1600 x 190) has its painted paper band on rows 57..164 (measured), so the band's
 * centre line is row 110.5 of 190, not the picture's middle (95). The ribbon is placed so that line sits on RIBBON_MID_Y,
 * and every ribbon item (face, star, coin, book, map and their numbers) is centred on RIBBON_MID_Y.
 */
export const RIBBON_PICTURE_H = 190;
export const RIBBON_PAPER_MID = 110.5;
export const RIBBON_MID_Y = 96;
/** World y of the ribbon picture's centre, so its paper band is centred on RIBBON_MID_Y. */
export const RIBBON_Y = RIBBON_MID_Y - (RIBBON_PAPER_MID - RIBBON_PICTURE_H / 2);

/** The face button: its center and tap size (top-left corner of the world). */
export const FACE_X = 85;
export const FACE_Y = RIBBON_MID_Y;
export const FACE_SIZE = 130;
/** The star icon sits to the right of the face button, with a gap. */
export const STAR_TOTAL_X = FACE_X + FACE_SIZE / 2 + 14 + 34;
export const STAR_TOTAL_Y = RIBBON_MID_Y;
/** The star number is drawn this far right of the icon, and is reserved this wide (up to 5 digits). */
export const STAR_TEXT_DX = 50;
export const STAR_TEXT_W = 110;
/** The coin counter sits right of the star number: icon radius, number offset and reserved width (up to 5 digits). */
export const COIN_R = 32;
/** The star and coin icons are drawn the same size (radius), and their numbers share one text style. */
export const RIBBON_ICON_R = COIN_R;
export const RIBBON_NUM_STYLE = { fontFamily: 'Arial, sans-serif', fontSize: '42px', fontStyle: 'bold', color: '#fff3d6', stroke: '#4e342e', strokeThickness: 7 };
export const COIN_TOTAL_X = STAR_TOTAL_X + STAR_TEXT_DX + STAR_TEXT_W + 8 + COIN_R;
export const COIN_TOTAL_Y = RIBBON_MID_Y;
export const COIN_TEXT_DX = 40;
export const COIN_TEXT_W = 110;
/** The book button sits right of the coin number. */
export const BOOK_SIZE = 110;
export const BOOK_X = COIN_TOTAL_X + COIN_TEXT_DX + COIN_TEXT_W + 12 + BOOK_SIZE / 2;
export const BOOK_Y = RIBBON_MID_Y;
/** The map button sits right of the book button. */
export const MAP_SIZE = 110;
export const MAP_X = BOOK_X + BOOK_SIZE / 2 + 12 + MAP_SIZE / 2;
export const MAP_Y = RIBBON_MID_Y;
/** The painted ribbon behind the face, star, book and map buttons ends here (left of the tug-of-war shelf). */
export const RIBBON_RIGHT = MAP_X + MAP_SIZE / 2 + 18;

// ---------------------------------------------------------------- strength tug-of-war (top right)

/** The shelf the tug-of-war sits on starts just right of the ribbon and is never wider than this. */
const TUG_LEFT = RIBBON_RIGHT + 12;
const TUG_MAX_W = 1100;
/** Content row (the tray of the shelf picture sits low), the picture's height, and the bar's thickness. */
export const TUG_Y = RIBBON_MID_Y;
export const TUG_SHELF_H = 161;
/**
 * The shelf picture (ui/shelf.png, 1600 x 161) has an inner tray opening (measured on the picture): rows 51..134 (the
 * floor and back wall, inside the rim and front lip), so its centre line is row 92.5, and columns 112..1488 (112 in
 * from each end, inside the leafy caps and curled rim). The picture is nine-sliced with 150 px caps, so these insets
 * stay the same number of world units at every shelf width. The shelf is placed so its tray centre sits on TUG_Y.
 */
export const SHELF_INNER = { left: 112, right: 112, top: 51, bottom: 134 };
export const SHELF_TRAY_MID = 92.5;
/** World y of the shelf picture's centre. */
export const SHELF_Y = TUG_Y - (SHELF_TRAY_MID - TUG_SHELF_H / 2);
export const TUG_BAR_H = 56;
/** Inner padding from the shelf's ends so everything sits inside the wood, clear of the leafy end caps. */
const TUG_PAD_L = 0;
const TUG_PAD_R = 0;
export const TUG_SWORD = 64;
export const TUG_FIST = 40;
/** A giant boss's picture stands in the red fist's place, this big. */
export const TUG_GIANT = 80;
/** Each strength number is drawn with its left edge at `...Text.x` and is reserved this wide (up to "120k"). */
export const TUG_TEXT_W = 88;
/** Height of a strength number's box (38 px bold text plus its outline). */
export const TUG_TEXT_H = 52;
const TUG_GAP = 6;
/** Space between a fist and its number. */
const TUG_FIST_GAP = 2;

export interface TugLayout {
  /** The whole shelf (painted picture), center and size. */
  shelf: Rect;
  /** The inner tray opening of the shelf: everything on the shelf stays inside it, centred on its centre line (TUG_Y). */
  inner: Rect;
  /** Tap target: the whole shelf, same as tapping the sword (at least 110 tall). */
  hit: Rect;
  sword: Rect;
  mineFist: Rect;
  mineText: { x: number; y: number };
  enemyFist: Rect;
  enemyText: { x: number; y: number };
  /** The tug bar: its center and full size. */
  bar: Rect;
}

/**
 * Where every piece of the tug-of-war goes for a world `worldW` wide. `mineW` and `enemyW` are the measured widths of the
 * two numbers (each at most TUG_TEXT_W; default is the 4-character reserve, like "1.2M"). The bar fills the tray between them.
 */
export function tugLayout(worldW: number, mineW = TUG_TEXT_W, enemyW = TUG_TEXT_W, enemyIcon = TUG_FIST): TugLayout {
  const left = TUG_LEFT;
  const right = Math.min(worldW - 10, left + TUG_MAX_W);
  const y = TUG_Y;
  const shelfTop = SHELF_Y - TUG_SHELF_H / 2;
  const innerL = left + SHELF_INNER.left;
  const innerR = right - SHELF_INNER.right;
  const inner: Rect = { x: (innerL + innerR) / 2, y: shelfTop + (SHELF_INNER.top + SHELF_INNER.bottom) / 2, w: innerR - innerL, h: SHELF_INNER.bottom - SHELF_INNER.top };
  const rect = (x0: number, w: number, h = w): Rect => ({ x: x0 + w / 2, y, w, h });
  const mw = Math.min(TUG_TEXT_W, Math.max(0, mineW));
  const ew = Math.min(TUG_TEXT_W, Math.max(0, enemyW));
  const x = innerL + TUG_PAD_L;
  // No sword icon on the shelf any more (James 2026-12-20): the bar gets the room. Kept as an empty rect.
  const sword = { x, y, w: 0, h: 0 };
  const mineFist = rect(x, TUG_FIST);
  const mineText = { x: x + TUG_FIST + TUG_FIST_GAP, y };
  const mineEnd = mineText.x + mw;
  // Enemy side, right to left: number, then his fist. (The red fist alone says "enemy"; there is no flag.)
  const enemyText = { x: innerR - TUG_PAD_R - ew, y };
  const enemyFist = rect(enemyText.x - TUG_FIST_GAP - enemyIcon, enemyIcon);
  const barL = mineEnd + TUG_GAP;
  const barR = enemyFist.x - enemyIcon / 2 - TUG_GAP;
  return {
    shelf: { x: (left + right) / 2, y: SHELF_Y, w: right - left, h: TUG_SHELF_H },
    inner,
    hit: { x: (left + right) / 2, y: TUG_Y, w: right - left, h: 140 },
    sword,
    mineFist,
    mineText,
    enemyFist,
    enemyText,
    bar: { x: (barL + barR) / 2, y, w: Math.max(0, barR - barL), h: TUG_BAR_H },
  };
}

/** Short, kid-readable number: whole below 1000, then 1.2k, 12k, 120k, 1.2M ... (at most 3 digits before the letter). */
export function shortNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1000) return String(Math.floor(n));
  const suffixes = ['k', 'M', 'B', 'T'];
  let v = n / 1000;
  let i = 0;
  while (v >= 1000 && i < suffixes.length - 1) {
    v /= 1000;
    i++;
  }
  // Cut (never round up) so 999,999 reads 999k, not 1000k.
  const text = v < 10 ? String(Math.floor(v * 10) / 10) : String(Math.floor(v));
  return text + suffixes[i];
}

/** Share of the tug bar that is the player's colour: mine / (mine + theirs), kept in 0.08..0.92 so both colours always show. */
export function tugShare(mine: number, theirs: number): number {
  const m = Number.isFinite(mine) && mine > 0 ? mine : 0;
  const t = Number.isFinite(theirs) && theirs > 0 ? theirs : 0;
  const share = m + t > 0 ? m / (m + t) : 0.5;
  return Math.min(0.92, Math.max(0.08, share));
}
/** Top of the grid area. The wooden frame (FRAME_PAD) hangs above the grid, so it starts below the top bar ribbon. */
export const BOARD_GRID_TOP = 215;
/** How far the painted wooden frame reaches out around the grid (world units). */
export const FRAME_PAD = 44;
/** Lowest edge of the grid; the rest (80 units) is a safe margin so the bottom row is never clipped. */
export const BOARD_BOTTOM = 1120;
export const BOARD_CELL_MAX = 300;
/** The egg art is drawn at this size (world units) and scaled by `eggScale`. */
export const EGG_ART_W = 240;
export const EGG_ART_H = 300;
const EGG_W_CELLS = 1.2;
const EGG_H_CELLS = 1.5;
/** The nest hangs below the egg: egg height times this is the egg plus its nest. */
const EGG_WITH_NEST = 1.55;
/** Nest picture (384 x 372) drawn this wide relative to the egg's height; its straw bowl centers 110 down, the egg dips 8% of its height into it. */
const NEST_W_PER_EGG_H = 0.92;
const NEST_ART_W = 384;
const NEST_ART_H = 372;
const NEST_BOWL_Y = 110;
const SWORD_H_CELLS = 0.9;
const GAP_CELLS = 0.3;
const COLUMN_GAP_CELLS = 0.15;
const BUTTON_MIN = 110;
/** The coin jar column, right of the sword and egg column: width and height in cells, and the gap before it. */
export const JAR_W = 180;
export const JAR_H = 225;
const JAR_GAP = 30;
/** The shop button is this big and sits this far above the jar. */
export const SHOP_SIZE = 190;
const SHOP_GAP = 24;
/** The settings gear is this big and sits this far above the shop button. */
export const GEAR_SIZE = 110;
const GEAR_GAP = 20;

/** The gift picture (ui/gift.png) is this big in its own pixels; it is drawn between GIFT_MIN_H and GIFT_MAX_H tall. */
export const GIFT_ART_W = 252;
export const GIFT_ART_H = 384;
export const GIFT_MIN_H = 150;
const GIFT_GOOD_H = 200;
const GIFT_MAX_H = 240;
/** Room kept round the gift (more than its hop). */
const GIFT_CLEAR = 14;
/** The gift never reaches up into the top band (ribbon and tug-of-war shelf). */
const GIFT_TOP = 175;

const GIFT_HOP_EVERY_MS = 7000;
const GIFT_HOP_MS = 460;
const GIFT_HOP_HEIGHT = 12;

/** The gift's vertical offset `ms` after it appeared: still, with one tiny hop at the end of every few seconds. */
export function giftHop(ms: number): number {
  const t = (ms % GIFT_HOP_EVERY_MS) - (GIFT_HOP_EVERY_MS - GIFT_HOP_MS);
  return t > 0 ? -GIFT_HOP_HEIGHT * Math.sin((Math.PI * t) / GIFT_HOP_MS) : 0;
}

/**
 * The first free place for the gift: low on the meadow beside the coin pot (wide screens), else above the gear, else
 * beside the gear above the stall, else over the sword (narrow screens with the biggest boards). A big gift in any of
 * those is preferred over a small one in the first.
 */
function placeGift(worldW: number, pot: Rect, stall: Rect, gear: Rect, sword: Rect, taken: Rect[]): Rect {
  const right = worldW - 12;
  const spots: ((w: number) => { x: number; bottom: number })[] = [
    (w) => ({ x: pot.x + pot.w / 2 + 2 * GIFT_CLEAR + w / 2, bottom: pot.y + pot.h / 2 }),
    (w) => ({ x: Math.min(gear.x, right - w / 2), bottom: gear.y - gear.h / 2 - GIFT_CLEAR }),
    (w) => ({ x: Math.max(gear.x + gear.w / 2 + GIFT_CLEAR + w / 2, Math.min(stall.x + stall.w / 2, right - w / 2)), bottom: stall.y - stall.h / 2 - GIFT_CLEAR }),
    (w) => ({ x: gear.x - gear.w / 2 - GIFT_CLEAR - w / 2, bottom: Math.min(sword.y - sword.h / 2, stall.y - stall.h / 2) - GIFT_CLEAR }),
  ];
  const sized = (h: number): { w: number; h: number } => ({ w: Math.max(BUTTON_MIN, Math.round((h * GIFT_ART_W) / GIFT_ART_H)), h });
  const clear = (r: Rect): boolean =>
    r.x + r.w / 2 <= right &&
    r.y - r.h / 2 >= GIFT_TOP &&
    taken.every((o) => Math.abs(r.x - o.x) >= (r.w + o.w) / 2 + GIFT_CLEAR - 1 || Math.abs(r.y - o.y) >= (r.h + o.h) / 2 + GIFT_CLEAR - 1);
  for (const least of [GIFT_GOOD_H, GIFT_MIN_H]) {
    for (const spot of spots) {
      for (let h = GIFT_MAX_H; h >= least; h -= 5) {
        const size = sized(h);
        const at = spot(size.w);
        const r: Rect = { x: at.x, y: at.bottom - h / 2, ...size };
        if (clear(r)) return r;
      }
    }
  }
  // Not reached for any supported world width and grid (the layout tests walk them all).
  const size = sized(GIFT_MIN_H);
  return { x: right - size.w / 2, y: GIFT_TOP + size.h / 2, ...size };
}

/** The baby giants' feet stand at this height at the lowest, and their tails stay this far off the board's frame. */
const BABY_FLOOR = 1180;
const BABY_EDGE = 12;

/** One friend: his picture bubble with him below it. */
export const FRIEND_W = 170;
export const FRIEND_H = 290;
const FRIEND_PITCH = 304;
/** Between a friend and the board's frame, and between the screen's edges and the board screen's content. */
const FRIEND_GAP = 10;
const SIDE_EDGE = 16;
/** Everything left of the grid that belongs to the friends: their strip, a gap and the frame. */
const FRIEND_STRIP = FRIEND_W + FRIEND_GAP + FRAME_PAD;

/**
 * Grid, sword and egg for a world `worldW` wide (and 1200 high). Cells grow to fill the space below the top band
 * (up to 300). The grid and the right column are centered across and down; the column holds the sword button above
 * the egg button, centered on the grid. The tug-of-war is at the top, the star total top-left, the version tag in the
 * bottom-right corner.
 */
export function boardLayout(worldW: number, cols: number, rows: number): BoardLayout & { eggScale: number } {
  const availH = BOARD_BOTTOM - BOARD_GRID_TOP;
  const byWidth = Math.floor((worldW - 2 * SIDE_EDGE - FRIEND_STRIP - JAR_W - JAR_GAP) / (cols + EGG_W_CELLS + GAP_CELLS));
  const cell = Math.max(1, Math.min(BOARD_CELL_MAX, Math.floor(availH / rows), byWidth));
  const gridW = cell * cols;
  const gridH = cell * rows;
  const gap = Math.round(cell * GAP_CELLS);
  const colW = Math.max(BUTTON_MIN, Math.round(cell * EGG_W_CELLS));
  const gapV = Math.round(cell * COLUMN_GAP_CELLS);
  const swordH = Math.max(BUTTON_MIN, Math.round(cell * SWORD_H_CELLS));
  // The egg keeps its shape; if the column would be taller than the grid it shrinks, but never below 110.
  const eggH = Math.max(BUTTON_MIN, Math.min(Math.round(cell * EGG_H_CELLS), Math.floor((gridH - swordH - gapV) / EGG_WITH_NEST)));
  const eggW = Math.max(BUTTON_MIN, Math.round((eggH * EGG_ART_W) / EGG_ART_H));
  // The jar keeps a fixed, big size on every board: right of the egg nest, bottom-aligned with it.
  const jarW = JAR_W;
  const jarH = JAR_H;
  const jarGap = JAR_GAP;
  const totalW = gridW + gap + colW + jarGap + jarW;
  // The friends' strip and the board are centered together.
  const left = Math.round((worldW - FRIEND_STRIP - totalW) / 2) + FRIEND_STRIP;
  const top = Math.round(BOARD_GRID_TOP + (availH - gridH) / 2);
  const grid: GridLayout = { cols, rows, cell, left, top };
  const colX = left + gridW + gap + colW / 2;
  const nestW = Math.round(eggH * NEST_W_PER_EGG_H);
  const nestS = nestW / NEST_ART_W;
  const eggBottomRel = swordH + gapV + eggH;
  const nestCenterRel = eggBottomRel - 0.08 * eggH + (NEST_ART_H / 2 - NEST_BOWL_Y) * nestS;
  const colH = Math.max(eggBottomRel, nestCenterRel + (NEST_ART_H / 2) * nestS);
  const colTop = top + (gridH - colH) / 2;
  const jarX = colX + colW / 2 + jarGap + jarW / 2;
  const nestBottom = colTop + nestCenterRel + (NEST_ART_H / 2) * nestS;
  const jarY = Math.max(top + jarH / 2, Math.min(top + gridH, nestBottom) - jarH / 2);
  const sword: Rect = { x: colX, y: colTop + swordH / 2, w: colW, h: swordH };
  const egg: Rect = { x: colX, y: colTop + swordH + gapV + eggH / 2, w: eggW, h: eggH };
  const nest: Rect = { x: colX, y: colTop + nestCenterRel, w: nestW, h: Math.round((nestW * NEST_ART_H) / NEST_ART_W) };
  const jar: Rect = { x: jarX, y: jarY, w: jarW, h: jarH };
  const shop: Rect = { x: jarX, y: jarY - jarH / 2 - SHOP_GAP - SHOP_SIZE / 2, w: SHOP_SIZE, h: SHOP_SIZE };
  const gear: Rect = { x: jarX, y: jarY - jarH / 2 - SHOP_GAP - SHOP_SIZE - GEAR_GAP - GEAR_SIZE / 2, w: GEAR_SIZE, h: GEAR_SIZE };
  const babiesL = left + gridW + FRAME_PAD + BABY_EDGE;
  const babiesR = Math.min(worldW - SIDE_EDGE, jarX + jarW / 2 + 60);
  const babiesT = Math.max(nestBottom, jarY + jarH / 2) + 4;
  const babies: Rect = { x: (babiesL + babiesR) / 2, y: (babiesT + BABY_FLOOR) / 2, w: babiesR - babiesL, h: BABY_FLOOR - babiesT };
  const tug = tugLayout(worldW);
  const framed: Rect = { x: left + gridW / 2, y: top + gridH / 2, w: gridW + 2 * FRAME_PAD, h: gridH + 2 * FRAME_PAD };
  const friendX = left - FRAME_PAD - FRIEND_GAP - FRIEND_W / 2;
  const friends: Rect[] = [-1, 0, 1].map((i) => ({ x: friendX, y: BOARD_GRID_TOP + availH / 2 + i * FRIEND_PITCH, w: FRIEND_W, h: FRIEND_H }));
  return {
    friends,
    grid,
    sword,
    egg,
    nest,
    eggScale: eggH / EGG_ART_H,
    tug,
    face: { x: FACE_X, y: FACE_Y, w: FACE_SIZE, h: FACE_SIZE },
    starX: STAR_TOTAL_X,
    starY: STAR_TOTAL_Y,
    coinX: COIN_TOTAL_X,
    coinY: COIN_TOTAL_Y,
    jar,
    book: { x: BOOK_X, y: BOOK_Y, w: BOOK_SIZE, h: BOOK_SIZE },
    map: { x: MAP_X, y: MAP_Y, w: MAP_SIZE, h: MAP_SIZE },
    shop,
    gear,
    babies,
    gift: placeGift(worldW, jar, shop, gear, sword, [framed, sword, egg, nest, jar, shop, gear, tug.shelf]),
  };
}

/**
 * Spots for `count` fighters inside `area`: a tidy block of rows, centered, each spot's cell no bigger than `cellMax`.
 * Returns the centers and the side of one cell.
 */
/** Picture radius for a fighter in a cell: never so big that neighbors (a cell apart) touch. `grow` makes enemies bigger. */
export function fighterRadius(cell: number, grow: number): number {
  // The picture is 1.95 radii across and the hp bar hangs below it, so a cell must also hold picture + 48 vertically.
  return Math.max(10, Math.min(cell * 0.36 * grow, cell * 0.46, (cell - 48) / 1.95));
}

/** The painted picture is this many radii across (matches ART_SIZE_PER_RADIUS in draw.ts). */
export const FIGHTER_PICTURE_PER_RADIUS = 1.95;

export function fightPositions(count: number, area: Rect, cellMax: number): { cell: number; points: { x: number; y: number }[] } {
  if (count <= 0) return { cell: 0, points: [] };
  const cols = Math.max(1, Math.ceil(Math.sqrt((count * area.w) / area.h)));
  const rows = Math.ceil(count / cols);
  const cell = Math.floor(Math.min(cellMax, area.w / cols, area.h / rows));
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const col = i % cols;
    points.push({
      x: area.x + area.w / 2 + (col - (inRow - 1) / 2) * cell,
      y: area.y + area.h / 2 + (row - (rows - 1) / 2) * cell,
    });
  }
  return { cell, points };
}

export const FIGHT_AREA_TOP = 190;
export const FIGHT_AREA_H = 900;
/** Empty space kept between the two boards (the face-off gap) and at the screen edges. */
export const FIGHT_BOARD_GAP = 140;
export const FIGHT_EDGE = 40;
export const FIGHT_CELL_MAX = 300;

export interface FightBoards {
  /** The player's board, on the left half, same shape as their merge board. */
  player: GridLayout;
  /** The enemy board, on the right half, same shape. */
  enemy: GridLayout;
}

/**
 * Two boards facing each other for a fight: the player's `cols` x `rows` grid on the left half, the enemy grid of the
 * same shape on the right half. Both use the same cell size (as big as fits, up to 300) and sit next to the middle gap.
 */
export function fightBoardLayout(worldW: number, cols: number, rows: number): FightBoards {
  const half = worldW / 2 - FIGHT_BOARD_GAP / 2 - FIGHT_EDGE;
  const cell = Math.max(1, Math.min(FIGHT_CELL_MAX, Math.floor(half / cols), Math.floor(FIGHT_AREA_H / rows)));
  const top = FIGHT_AREA_TOP + (FIGHT_AREA_H - cell * rows) / 2;
  return {
    player: { cols, rows, cell, left: worldW / 2 - FIGHT_BOARD_GAP / 2 - cell * cols, top },
    enemy: { cols, rows, cell, left: worldW / 2 + FIGHT_BOARD_GAP / 2, top },
  };
}

// ---------------------------------------------------------------- painted fight layout

/** Top and bottom of the area the two teams stand in (below the banner, above the grass edge). */
export const FIGHT2_TOP = 228;
export const FIGHT2_BOTTOM = 1148;
export const FIGHT2_MID_GAP = 80;
export const FIGHT2_EDGE = 40;
export const FIGHT2_S_MAX = 300;
/** One fighter slot is `s` wide and this many `s` tall (heart bar, picture, stand). */
export const FIGHT2_SLOT_H = 1.7;
/** The creature picture (before the level growth) is this many `s` across. */
export const FIGHT2_PICTURE = 0.9;

/** Stump picture shapes (height / width): light player stand and dark enemy stand. */
export const STAND_ASPECT = { player: 253 / 384, enemy: 261 / 356 };

export interface FighterBox {
  /** Drawn width of the creature picture (after the level growth), between 70% and 100% of the slot width. */
  pictureW: number;
  standW: number;
  standH: number;
  /** Heights above the slot's bottom edge (y grows upward): feet on the stand's top face, picture middle and top, the crown/glow reach, bar bottom and top. */
  feetUp: number;
  centerUp: number;
  pictureTopUp: number;
  crownTopUp: number;
  barBottomUp: number;
  barTopUp: number;
  barH: number;
}

/**
 * The vertical stack of one fighter in a slot `s` wide, measured up from the slot's bottom: stand, creature (feet on the
 * stand's top face), room for a crown or gold ring, then the heart bar directly above the head. Low levels draw smaller
 * (never under 70% of the slot), the stand is 0.9 x the picture's width, and `barTopUp` never passes FIGHT2_SLOT_H * s.
 */
export function fighterBox(s: number, level: number, side: 'player' | 'enemy', boss = false, champion = false): FighterBox {
  const top = boss || champion;
  const frac = top ? 1 : 0.7 + (0.3 * (levelScale(level) - 0.72)) / 0.4;
  const pictureW = s * frac;
  const standW = pictureW * 0.9;
  const standH = standW * STAND_ASPECT[side];
  const feetUp = standH * 0.7;
  const pictureTopUp = feetUp + pictureW * 0.92;
  const lvl = Math.floor(level);
  const head = top || lvl >= 10 ? 0.16 : lvl >= 5 ? 0.08 : 0.02;
  const crownTopUp = pictureTopUp + pictureW * head;
  const barH = s * 0.13;
  return { pictureW, standW, standH, feetUp, centerUp: feetUp + pictureW * 0.42, pictureTopUp, crownTopUp, barBottomUp: crownTopUp, barTopUp: crownTopUp + barH, barH };
}

export interface FightSide2 {
  cols: number;
  rows: number;
  /** Bottom-center of each slot, in team order (row by row, left to right). */
  points: { x: number; y: number }[];
}

export interface FightLayout {
  /** Width of one slot; the picture, stand and heart bar are all drawn from this. Same on both sides. */
  s: number;
  player: FightSide2;
  enemy: FightSide2;
}

/** The biggest slot width for `n` fighters in a `w` x `h` area, and the column count that gives it. */
function bestPacking(n: number, w: number, h: number): { cols: number; s: number } {
  let best = { cols: 1, s: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const s = Math.min(FIGHT2_S_MAX, w / cols, h / (rows * FIGHT2_SLOT_H));
    if (s > best.s) best = { cols, s };
  }
  return best;
}

function packSide(n: number, s: number, cols: number, left: number, w: number): FightSide2 {
  const rows = Math.max(1, Math.ceil(n / cols));
  const rowH = s * FIGHT2_SLOT_H;
  const areaH = FIGHT2_BOTTOM - FIGHT2_TOP;
  const top = FIGHT2_TOP + (areaH - rows * rowH) / 2;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const col = i % cols;
    points.push({ x: left + w / 2 + (col - (inRow - 1) / 2) * s, y: top + (row + 1) * rowH });
  }
  return { cols, rows, points };
}

/**
 * The painted fight screen: the player's team fills the left half and the enemies the right half, each on its own
 * stand. Slots are as big as will fit (the same size for both teams, up to 300 wide), packed in rows and centered.
 */
export function fightLayout(worldW: number, nPlayer: number, nEnemy: number): FightLayout {
  const halfW = worldW / 2 - FIGHT2_MID_GAP / 2 - FIGHT2_EDGE;
  const h = FIGHT2_BOTTOM - FIGHT2_TOP;
  const pp = bestPacking(nPlayer, halfW, h);
  const ep = bestPacking(nEnemy, halfW, h);
  const s = Math.floor(Math.max(10, Math.min(nPlayer > 0 ? pp.s : FIGHT2_S_MAX, nEnemy > 0 ? ep.s : FIGHT2_S_MAX)));
  // Re-pick the column count for the shared size (the smaller team may now fit in fewer, wider rows).
  const colsFor = (n: number): number => {
    for (let cols = 1; cols <= Math.max(1, n); cols++) if (s * cols <= halfW && s * FIGHT2_SLOT_H * Math.ceil(n / cols) <= h) return cols;
    return Math.max(1, n);
  };
  return {
    s,
    player: packSide(nPlayer, s, colsFor(nPlayer), FIGHT2_EDGE, halfW),
    enemy: packSide(nEnemy, s, colsFor(nEnemy), worldW / 2 + FIGHT2_MID_GAP / 2, halfW),
  };
}

/** A giant boss stands this much of the world's height, or as much of it as fits his side of the screen. */
export const GIANT_BOSS_HEIGHT = 0.6;
/** Where his feet are, near the bottom of the screen. */
export const GIANT_BOSS_FEET_Y = 1140;
/** Room left at the middle of the screen and at its right edge. */
const GIANT_BOSS_MID = 20;
const GIANT_BOSS_EDGE = 30;

export interface GiantBossLayout {
  /** Scale of his sprite sheet. */
  scale: number;
  /** Where his feet go. */
  feetX: number;
  feetY: number;
  /** The middle of his body (what the player's creatures shoot at). */
  centerX: number;
  centerY: number;
  /** His standing body's size. */
  width: number;
  height: number;
}

/**
 * Where a giant boss stands: alone and very big in the enemy half, facing left, tail and all on screen. `bodyHeight`,
 * `bodyWidth` and `bodyLeft` are his sheet's (`bodyLeft` is how far he reaches behind his feet).
 */
export function giantBossLayout(worldW: number, bodyHeight: number, bodyWidth: number, bodyLeft: number): GiantBossLayout {
  const left = worldW / 2 + GIANT_BOSS_MID;
  const right = worldW - GIANT_BOSS_EDGE;
  const scale = Math.min((GIANT_BOSS_HEIGHT * WORLD_H) / bodyHeight, (right - left) / bodyWidth);
  const width = bodyWidth * scale;
  const height = bodyHeight * scale;
  const centerX = (left + right) / 2;
  // Facing left, his tail is on the right: the body runs from `feetX - (width - tail)` to `feetX + tail`.
  const feetX = centerX - (bodyLeft * scale - width / 2);
  return { scale, feetX, feetY: GIANT_BOSS_FEET_Y, centerX, centerY: GIANT_BOSS_FEET_Y - height * 0.45, width, height };
}

/** How many dots to show for a team of `n` (one each up to 10, then ten), and how many of them are still lit when `alive` of `n` stand. */
export function teamDots(n: number, alive: number): { total: number; lit: number } {
  const total = Math.min(10, Math.max(0, n));
  if (n <= 0) return { total: 0, lit: 0 };
  const a = Math.max(0, Math.min(n, alive));
  const lit = n <= 10 ? a : a === 0 ? 0 : Math.max(1, Math.round((a / n) * total));
  return { total, lit };
}

/** X of the n-th of `count` items centered in a row `spacing` apart. */
export function rowCenterX(worldW: number, count: number, n: number, spacing: number): number {
  return worldW / 2 + (n - (count - 1) / 2) * spacing;
}

// ---------------------------------------------------------------- fight playback

export interface FightStep {
  /** Milliseconds from the start of the fight scene. */
  atMs: number;
  event: FightEvent;
  /** A secret monster's one attack: all the hits it lands together (`event` is the first of them). */
  volley?: Extract<FightEvent, { type: 'hit' }>[];
}

export interface FightTimeline {
  steps: FightStep[];
  /** Both teams slide in and bounce for this long before the first hit. */
  introMs: number;
  /** From one attack to the next. */
  attackMs: number;
  /** When the result should show. */
  totalMs: number;
}

export const FIGHT_INTRO_MS = 1200;
/** Slow enough to see who shoots at whom: one attack at a time, about a second each. */
export const FIGHT_ATTACK_MS = 1100;
/** In a fight with very many knockouts the next one winds up while a shot is still in the air. */
export const FIGHT_ATTACK_MIN_MS = 600;
/** Attacks share this long at normal speed (a crowded fight that needs more than the shortest attacks allow runs over). */
export const FIGHT_HIT_BUDGET_MS = 45000;
/** A fight shows about this many attacks; more only when it has more knockouts to show. */
export const FIGHT_TURNS = 40;
export const FIGHT_OUTRO_MS = 500;
export const FIGHT_MIN_TOTAL_MS = 4000;
/** At 1x the whole fight plays this much faster than the times here (James: plain 1x was too slow). 2x and 3x go on top. */
export const FIGHT_PACE = 1.5;
/** Baby Cosmodon's opening stomp: he hops in, stomps and hops out again; the attacks and the result wait this long. */
export const BUDDY_STOMP_MS = 900;
/** What the speed button goes through, tap by tap. */
export const FIGHT_SPEEDS = [1, 2, 3] as const;

/** The speed after `speed` on the button: 1, 2, 3 and around again. */
export function nextFightSpeed(speed: number): number {
  return FIGHT_SPEEDS[(FIGHT_SPEEDS.findIndex((s) => s === speed) + 1) % FIGHT_SPEEDS.length]!;
}

/**
 * Which of `n` attacks to show: all the `needed` ones, and others in the biggest gaps between them until there are
 * `FIGHT_TURNS` (or a quarter more than the needed ones, so a crowded fight is not only knockouts). In order.
 */
export function pickTurns(n: number, needed: number[]): number[] {
  const want = Math.min(n, Math.max(FIGHT_TURNS, Math.ceil(needed.length * 1.25)));
  const picked = [...new Set(needed)].sort((a, b) => a - b);
  while (picked.length < want) {
    let at = 0;
    let gap = 0;
    for (let i = 0; i <= picked.length; i++) {
      const size = (picked[i] ?? n) - (picked[i - 1] ?? -1) - 1;
      if (size > gap) {
        gap = size;
        at = i;
      }
    }
    picked.splice(at, 0, (picked[at - 1] ?? -1) + Math.ceil(gap / 2));
  }
  return picked;
}

/**
 * When every fight event is played. Hits go one at a time in tick order, the two sides taking turns inside a tick
 * (player first), so both teams visibly attack. `hp` is each fighter's starting health: displayed health is tracked,
 * and once a fighter the sim marks down reaches 0, its 'down' follows that hit and every later hit on it or by it is
 * dropped (overkill from the simultaneous sim).
 *
 * The sim has hundreds of small hits, far too many to follow. Only some attacks are shown (`pickTurns`: every knockout,
 * and others in between), one at a time; what the left-out ones took is added to the next shown hit on the same target,
 * so nobody loses health without a shot landing and everybody falls exactly when the sim says. A fight shorter than 4 s
 * gets a longer face-off before the first hit.
 */
export function fightTimeline(
  events: FightEvent[],
  _ticks: number,
  hp?: { player: number[]; enemy: number[] },
  /** True for a fighter whose hits in one tick are one attack (a secret monster). */
  isVolley?: (side: 'player' | 'enemy', from: number) => boolean,
): FightTimeline {
  type Hit = Extract<FightEvent, { type: 'hit' }>;
  type Down = Extract<FightEvent, { type: 'down' }>;
  const byTick = new Map<number, FightEvent[]>();
  for (const ev of events) byTick.set(ev.tick, [...(byTick.get(ev.tick) ?? []), ev]);
  const tickKeys = [...byTick.keys()].sort((a, b) => a - b);
  /** One entry per attack: a single hit, or all of a volley's hits in that tick. */
  const ordered: Hit[][] = [];
  const attacks = (hits: Hit[]): Hit[][] => {
    const out: Hit[][] = [];
    const open = new Map<number, Hit[]>();
    for (const h of hits) {
      const joined = isVolley?.(h.side, h.from) ? open.get(h.from) : undefined;
      if (joined) joined.push(h);
      else {
        const group = [h];
        open.set(h.from, group);
        out.push(group);
      }
    }
    return out;
  };
  const simDowns = new Map<string, Down>();
  for (const tick of tickKeys) {
    const list = byTick.get(tick)!;
    const p = attacks(list.filter((e): e is Hit => e.type === 'hit' && e.side === 'player'));
    const e2 = attacks(list.filter((e): e is Hit => e.type === 'hit' && e.side === 'enemy'));
    for (let i = 0; i < Math.max(p.length, e2.length); i++) {
      if (p[i]) ordered.push(p[i]!);
      if (e2[i]) ordered.push(e2[i]!);
    }
    for (const d of list) if (d.type === 'down') simDowns.set(`${d.side}:${d.index}`, d);
  }
  const key = (side: string, i: number): string => `${side}:${i}`;
  const left = new Map<string, number>();
  if (hp) {
    hp.player.forEach((v, i) => left.set(key('player', i), v));
    hp.enemy.forEach((v, i) => left.set(key('enemy', i), v));
  }
  const gone = new Set<string>();
  const items: { hits: Hit[]; downs: Down[] }[] = [];
  for (const attack of ordered) {
    const first = attack[0]!;
    const other = first.side === 'player' ? 'enemy' : 'player';
    const hits = attack.filter((h) => !gone.has(key(h.side, h.from)) && !gone.has(key(other, h.to)));
    if (hits.length === 0) continue;
    const item = { hits, downs: [] as Down[] };
    items.push(item);
    for (const h of hits) {
      const tk = key(other, h.to);
      const rest = left.get(tk);
      if (rest === undefined) continue;
      const now = rest - h.damage;
      left.set(tk, now);
      const d = simDowns.get(tk);
      if (now <= 0 && d) {
        gone.add(tk);
        item.downs.push(d);
      }
    }
  }
  // Downs the displayed hp never produced: after the last shown hit on that fighter (else the last hit overall).
  const looseDowns: Down[] = [];
  for (const [k, d] of simDowns) {
    if (gone.has(k)) continue;
    let at = -1;
    items.forEach((m, i) => {
      if (m.hits.some((h) => h.side !== d.side && h.to === d.index)) at = i;
    });
    if (at < 0) at = items.length - 1;
    if (at >= 0) items[at]!.downs.push(d);
    else looseDowns.push(d);
  }
  const shown = new Set(pickTurns(items.length, items.flatMap((m, i) => (m.downs.length > 0 ? [i] : []))));
  const waiting = new Map<string, number>();
  const turns: { hits: Hit[]; downs: Down[] }[] = [];
  items.forEach((m, i) => {
    const hits = m.hits.map((h) => {
      const tk = key(h.side === 'player' ? 'enemy' : 'player', h.to);
      const damage = h.damage + (waiting.get(tk) ?? 0);
      waiting.set(tk, shown.has(i) ? 0 : damage);
      return { ...h, damage };
    });
    if (shown.has(i)) turns.push({ hits, downs: m.downs });
  });
  const n = turns.length;
  const attackMs = n > 0 ? Math.max(FIGHT_ATTACK_MIN_MS, Math.min(FIGHT_ATTACK_MS, Math.floor(FIGHT_HIT_BUDGET_MS / n))) : FIGHT_ATTACK_MS;
  /** A knockout waits until the shot that causes it has landed. */
  const downAfter = ATTACK_IMPACT_MAX_MS + 40;
  let introMs = FIGHT_INTRO_MS;
  let totalMs = introMs + (n > 0 ? (n - 1) * attackMs + Math.max(attackMs, downAfter) : 0) + FIGHT_OUTRO_MS;
  if (n > 0 && totalMs < FIGHT_MIN_TOTAL_MS) {
    introMs += FIGHT_MIN_TOTAL_MS - totalMs; // a longer face-off before the first hit
    totalMs = FIGHT_MIN_TOTAL_MS;
  }
  const steps: FightStep[] = [];
  turns.forEach((m, i) => {
    const at = introMs + i * attackMs;
    const first = m.hits[0]!;
    steps.push(isVolley?.(first.side, first.from) ? { atMs: at, event: first, volley: m.hits } : { atMs: at, event: first });
    for (const d of m.downs) steps.push({ atMs: at + downAfter, event: d });
  });
  for (const d of looseDowns) steps.push({ atMs: introMs, event: d });
  steps.sort((a, b) => a.atMs - b.atMs);
  return { steps, introMs, attackMs, totalMs };
}

// ---------------------------------------------------------------- fight projectiles

export type ProjectileShape = 'fireball' | 'waterball' | 'rock' | 'gust' | 'puff' | 'lava' | 'bolt' | 'mud' | 'cloud' | 'dust' | 'star' | 'shard' | 'snowball' | 'moon' | 'bone';
export type TrailKind = 'ember' | 'drop' | 'leaf' | 'streak' | 'smoke' | 'spark' | 'rain' | 'dust' | 'star' | 'snow' | 'gem';

export interface ProjectileStyle {
  shape: ProjectileShape;
  /** Main color of the projectile. */
  color: number;
  /** Second color (core, highlight or leaf). */
  accent: number;
  /** What the little trail and impact bits look like. */
  trail: TrailKind;
  /** Color of the impact burst. */
  burst: number;
  /** Outline of a shard, moon or bone (ice blue when missing). */
  edge?: number;
}

const PROJECTILE_STYLES: Record<string, ProjectileStyle> = {
  fire: { shape: 'fireball', color: 0xff7043, accent: 0xffeb3b, trail: 'ember', burst: 0xff9800 },
  water: { shape: 'waterball', color: 0x42a5f5, accent: 0xe1f5fe, trail: 'drop', burst: 0x4fc3f7 },
  ice: { shape: 'shard', color: 0x81d4fa, accent: 0xe1f5fe, trail: 'snow', burst: 0xb3e5fc },
  slush: { shape: 'waterball', color: 0x4dd0e1, accent: 0xffffff, trail: 'snow', burst: 0x80deea },
  yeti: { shape: 'snowball', color: 0xf5fbff, accent: 0x7cb342, trail: 'snow', burst: 0xcfe8f5 },
  aurora: { shape: 'star', color: 0x4db6ac, accent: 0x7ee8c0, trail: 'snow', burst: 0x7ee8c0 },
  crystal: { shape: 'shard', color: 0xe57bc8, accent: 0xfbdcf4, trail: 'gem', burst: 0xe57bc8, edge: 0x6a1b9a },
  opal: { shape: 'fireball', color: 0xff8a50, accent: 0xf3b0ff, trail: 'gem', burst: 0xffab66 },
  pearl: { shape: 'waterball', color: 0x5c7ee0, accent: 0xffffff, trail: 'gem', burst: 0x9db4f5 },
  glimmer: { shape: 'star', color: 0xd9a7e8, accent: 0xffe08a, trail: 'gem', burst: 0xe6c5f0 },
  moon: { shape: 'moon', color: 0xffd54f, accent: 0xfff8d6, trail: 'star', burst: 0xffe082, edge: 0x3949ab },
  lantern: { shape: 'fireball', color: 0xff8f3c, accent: 0xfff3b0, trail: 'star', burst: 0xffb74d },
  mooncroc: { shape: 'waterball', color: 0x26a6b8, accent: 0xffe082, trail: 'star', burst: 0x80deea },
  mushroom: { shape: 'puff', color: 0x6ea8dc, accent: 0xffffff, trail: 'leaf', burst: 0x9cc9f0 },
  dino: { shape: 'bone', color: 0xfff3d6, accent: 0xaeea00, trail: 'dust', burst: 0xd4e157, edge: 0x6d4c41 },
  spino: { shape: 'lava', color: 0xe53935, accent: 0xffc107, trail: 'ember', burst: 0xff7043 },
  fossil: { shape: 'rock', color: 0xa1887f, accent: 0xfff3d6, trail: 'dust', burst: 0xbcaaa4 },
  ptero: { shape: 'gust', color: 0xe3f2fd, accent: 0xffb74d, trail: 'streak', burst: 0x90caf9 },
  star: { shape: 'star', color: 0xffd54f, accent: 0x7c4dff, trail: 'star', burst: 0xb388ff },
  comet: { shape: 'fireball', color: 0xff6d00, accent: 0xffe082, trail: 'ember', burst: 0xffab40 },
  jellystar: { shape: 'waterball', color: 0x3f7de8, accent: 0xffd54f, trail: 'star', burst: 0x82b1ff },
  pegastar: { shape: 'gust', color: 0xf3e5f5, accent: 0xb39ddb, trail: 'star', burst: 0xd1c4e9 },
  robot: { shape: 'shard', color: 0x90a4ae, accent: 0x29b6f6, trail: 'spark', burst: 0x29b6f6 },
  rocket: { shape: 'fireball', color: 0xe53935, accent: 0xffc107, trail: 'ember', burst: 0xff7043 },
  subbot: { shape: 'waterball', color: 0x1e5fb4, accent: 0x29b6f6, trail: 'drop', burst: 0x64b5f6 },
  digger: { shape: 'rock', color: 0xf9a825, accent: 0x8d6e63, trail: 'dust', burst: 0xffca28 },
  candy: { shape: 'shard', color: 0xf06292, accent: 0xffffff, trail: 'star', burst: 0xf48fb1 },
  toffee: { shape: 'fireball', color: 0xff8f00, accent: 0xffd54f, trail: 'ember', burst: 0xffb300 },
  cookie: { shape: 'rock', color: 0x8d5524, accent: 0xfff3e0, trail: 'dust', burst: 0xbf8040 },
  cotton: { shape: 'puff', color: 0xf8bbd0, accent: 0xb3e5fc, trail: 'smoke', burst: 0xf8bbd0 },
  space: { shape: 'shard', color: 0xcfd8dc, accent: 0x42a5f5, trail: 'star', burst: 0x90caf9 },
  meteor: { shape: 'fireball', color: 0x5d4037, accent: 0xff8f00, trail: 'ember', burst: 0xff7043 },
  astroseal: { shape: 'waterball', color: 0x81d4fa, accent: 0xffffff, trail: 'drop', burst: 0xb3e5fc },
  crater: { shape: 'rock', color: 0x9e9e9e, accent: 0x42a5f5, trail: 'dust', burst: 0xbdbdbd },
  sun: { shape: 'fireball', color: 0xffc107, accent: 0xfff59d, trail: 'star', burst: 0xffd54f },
  sunfish: { shape: 'waterball', color: 0xffb300, accent: 0x4dd0e1, trail: 'drop', burst: 0xffe082 },
  sunflower: { shape: 'shard', color: 0xfdd835, accent: 0x6d4c41, trail: 'leaf', burst: 0xfdd835 },
  flare: { shape: 'gust', color: 0xffab91, accent: 0xff6f00, trail: 'ember', burst: 0xff8a65 },
  mars: { shape: 'rock', color: 0xbf360c, accent: 0xffab91, trail: 'dust', burst: 0xd84315 },
  rover: { shape: 'fireball', color: 0xd50000, accent: 0xffffff, trail: 'spark', burst: 0xff5252 },
  martian: { shape: 'waterball', color: 0x43a047, accent: 0xccff90, trail: 'drop', burst: 0x9ccc65 },
  saucer: { shape: 'gust', color: 0xcfd8dc, accent: 0x76ff03, trail: 'streak', burst: 0xb2ff59 },
  saturn: { shape: 'shard', color: 0x9575cd, accent: 0xffd54f, trail: 'star', burst: 0xb39ddb },
  firering: { shape: 'fireball', color: 0xff5722, accent: 0xab47bc, trail: 'ember', burst: 0xff8a65 },
  geode: { shape: 'rock', color: 0x8d6e63, accent: 0xce93d8, trail: 'dust', burst: 0xab47bc },
  nebula: { shape: 'gust', color: 0xce93d8, accent: 0xfff59d, trail: 'star', burst: 0xe1bee7 },
  earth: { shape: 'rock', color: 0x8d6e63, accent: 0x66bb6a, trail: 'leaf', burst: 0x8d6e63 },
  air: { shape: 'gust', color: 0xe3f2fd, accent: 0x90caf9, trail: 'streak', burst: 0xb3e5fc },
  steam: { shape: 'puff', color: 0xeceff1, accent: 0xb0bec5, trail: 'smoke', burst: 0xcfd8dc },
  lava: { shape: 'lava', color: 0xff5722, accent: 0xffc107, trail: 'ember', burst: 0xff5722 },
  lightning: { shape: 'bolt', color: 0xffeb3b, accent: 0xffffff, trail: 'spark', burst: 0xffee58 },
  mud: { shape: 'mud', color: 0x6d4c41, accent: 0x4e342e, trail: 'dust', burst: 0x795548 },
  rain_cloud: { shape: 'cloud', color: 0x90a4ae, accent: 0x4fc3f7, trail: 'rain', burst: 0x4fc3f7 },
  dust_bunny: { shape: 'dust', color: 0xd7b98e, accent: 0xa1887f, trail: 'dust', burst: 0xd7b98e },
};

const STAR_STYLE: ProjectileStyle = { shape: 'star', color: 0xffffff, accent: 0xfff59d, trail: 'star', burst: 0xfff59d };

/**
 * What a creature kind shoots. Elements and mixes have their own look; an unknown kind uses the style of the first
 * parent of its recipe when `parents` is given (and that is known), else a white star.
 */
export function projectileStyle(kind: string, parents?: readonly string[] | null): ProjectileStyle {
  const own = PROJECTILE_STYLES[kind];
  if (own) return own;
  for (const p of parents ?? []) {
    const base = PROJECTILE_STYLES[p];
    if (base) return base;
  }
  return STAR_STYLE;
}

/** Fight projectiles, their trail bits and their impact bursts are drawn this many times bigger than the base sizes. */
export const PROJECTILE_SCALE = 1.5;
/** Smallest projectile diameter in world units (44 * PROJECTILE_SCALE). */
export const PROJECTILE_MIN_D = 44 * PROJECTILE_SCALE;

/** Diameter of a projectile shot by a fighter of picture `radius` (champions 1.5x, bosses 1.4x on top). Never below PROJECTILE_MIN_D. */
export function projectileSize(radius: number, champion = false, boss = false): number {
  return Math.max(44, radius * 1.05) * PROJECTILE_SCALE * (champion ? 1.5 : 1) * (boss ? 1.4 : 1);
}

/** Every attack: a short wind-up hop, then the projectile flies, then it lands (impact). */
export const ATTACK_WINDUP_MS = 320;
export const PROJECTILE_FLIGHT_MIN_MS = 400;
export const PROJECTILE_FLIGHT_MAX_MS = 600;
export const BOLT_FLASH_MS = 300;
/** The latest any impact can land after its attack starts. */
export const ATTACK_IMPACT_MAX_MS = ATTACK_WINDUP_MS + PROJECTILE_FLIGHT_MAX_MS;

/** Wind-up, flight and impact times (ms from the start of the attack) for a shot over `dist` world units. */
export function attackTiming(dist: number, instant = false): { windupMs: number; flightMs: number; impactMs: number } {
  const d = Number.isFinite(dist) ? Math.max(0, dist) : 0;
  const flightMs = instant ? BOLT_FLASH_MS : Math.round(Math.min(PROJECTILE_FLIGHT_MAX_MS, Math.max(PROJECTILE_FLIGHT_MIN_MS, d * 0.6)));
  return { windupMs: ATTACK_WINDUP_MS, flightMs, impactMs: ATTACK_WINDUP_MS + flightMs };
}

// ---------------------------------------------------------------- secret monster attacks

export type EruptionStyle = 'geyser' | 'wave' | 'lightning' | 'vines' | 'mist' | 'crystals' | 'ice' | 'gems' | 'moons' | 'lavarocks' | 'starshards' | 'sparkbolts' | 'rockcandy' | 'moonstones' | 'sunbursts' | 'marsrocks' | 'gemshards';

const ERUPTIONS: Record<string, EruptionStyle> = {
  thumpadon: 'geyser',
  thumpadon_tidal: 'wave',
  thumpadon_storm: 'lightning',
  thumpadon_grove: 'vines',
  thumpadon_mist: 'mist',
  thumpadon_prism: 'crystals',
  thumpadon_frost: 'ice',
  thumpadon_crystal: 'gems',
  thumpadon_moon: 'moons',
  thumpadon_dino: 'lavarocks',
  thumpadon_star: 'starshards',
  thumpadon_robot: 'sparkbolts',
  thumpadon_candy: 'rockcandy',
  thumpadon_space: 'moonstones',
  thumpadon_sun: 'sunbursts',
  thumpadon_mars: 'marsrocks',
  thumpadon_saturn: 'gemshards',
};

/** How the ground erupts for a secret monster kind. */
export function eruptionStyle(kind: string): EruptionStyle {
  return ERUPTIONS[kind] ?? 'geyser';
}

/** In a fight the roar is sped up so the boulder leaves his mouth this soon, then flies this long. */
export const SECRET_RELEASE_MS = 320;
export const SECRET_FLIGHT_MS = 520;

/** Timings of a secret monster's attack, for a roar sheet that releases on `releaseFrame` at `fps`. */
export function secretAttackTiming(releaseFrame: number, fps: number): { rate: number; releaseMs: number; flightMs: number; impactMs: number } {
  const rate = (releaseFrame * 1000) / fps / SECRET_RELEASE_MS;
  return { rate, releaseMs: SECRET_RELEASE_MS, flightMs: SECRET_FLIGHT_MS, impactMs: SECRET_RELEASE_MS + SECRET_FLIGHT_MS };
}

// ---------------------------------------------------------------- level look (size and power)

/** Art size factor by level: 0.72 at level 1 rising in a straight line to 1.12 at level 10 (level is clamped to 1..10). */
export function levelScale(level: number): number {
  const l = Number.isFinite(level) ? Math.min(10, Math.max(1, level)) : 1;
  return 0.72 + ((l - 1) / 9) * 0.4;
}

export interface PowerLook {
  /** A soft pulsing glow in the creature's color behind the picture. */
  glow: boolean;
  /** Small sparkles slowly orbiting the picture (0 for none). */
  sparkles: number;
  /** A gold ring around the picture. */
  ring: boolean;
  /** Multiplier for the level badge size. */
  badgeScale: number;
}

/** Extra look by level: 5-7 glow, 8-9 glow plus 3 sparkles, 10 adds a gold ring and a bigger badge. */
export function powerLook(level: number): PowerLook {
  const l = Number.isFinite(level) ? Math.floor(level) : 1;
  return {
    glow: l >= 5,
    sparkles: l >= 8 ? 3 : 0,
    ring: l >= 10,
    badgeScale: l >= 10 ? 1.2 : 1,
  };
}
