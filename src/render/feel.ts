/**
 * Pure helpers for the merge board's feel. No Phaser, no DOM: only maths on plain values, so Vitest can test them.
 */
import type { BoardEvent } from '../sim/board';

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
  /** Center of the small enemy row at the top. */
  enemyX: number;
  enemyY: number;
  /** The player's face button, top-left: center and tap size (at least 110). */
  face: Rect;
  /** Center of the star total icon (just right of the face button); the number sits to its right. */
  starX: number;
  starY: number;
  versionX: number;
  versionY: number;
}

export const ENEMY_ROW_Y = 95;
/** The face button: its center and tap size (top-left corner of the world). */
export const FACE_X = 85;
export const FACE_Y = 80;
export const FACE_SIZE = 130;
/** The star icon sits to the right of the face button, with a gap. */
export const STAR_TOTAL_X = FACE_X + FACE_SIZE / 2 + 20 + 34;
export const STAR_TOTAL_Y = FACE_Y;
/** The star number is drawn this far right of the icon, and is reserved this wide (up to 5 digits). */
export const STAR_TEXT_DX = 50;
export const STAR_TEXT_W = 170;
export const BOARD_GRID_TOP = 170;
/** Lowest edge of the grid; the rest (80 units) is a safe margin so the bottom row is never clipped. */
export const BOARD_BOTTOM = 1120;
export const BOARD_CELL_MAX = 300;
/** The egg art is drawn at this size (world units) and scaled by `eggScale`. */
export const EGG_ART_W = 240;
export const EGG_ART_H = 300;
const BOARD_MARGIN = 60;
const EGG_W_CELLS = 1.2;
const EGG_H_CELLS = 1.5;
const SWORD_H_CELLS = 0.9;
const GAP_CELLS = 0.3;
const COLUMN_GAP_CELLS = 0.15;
const BUTTON_MIN = 110;

/**
 * Grid, sword and egg for a world `worldW` wide (and 1200 high). Cells grow to fill the space below the top band
 * (up to 300). The grid and the right column are centered across and down; the column holds the sword button above
 * the egg button, centered on the grid. The enemy row is at the top, the star total top-left, the version tag in the
 * bottom-right corner.
 */
export function boardLayout(worldW: number, cols: number, rows: number): BoardLayout & { eggScale: number } {
  const availH = BOARD_BOTTOM - BOARD_GRID_TOP;
  const byWidth = Math.floor((worldW - 2 * BOARD_MARGIN) / (cols + EGG_W_CELLS + GAP_CELLS));
  const cell = Math.max(1, Math.min(BOARD_CELL_MAX, Math.floor(availH / rows), byWidth));
  const gridW = cell * cols;
  const gridH = cell * rows;
  const gap = Math.round(cell * GAP_CELLS);
  const colW = Math.max(BUTTON_MIN, Math.round(cell * EGG_W_CELLS));
  const gapV = Math.round(cell * COLUMN_GAP_CELLS);
  const swordH = Math.max(BUTTON_MIN, Math.round(cell * SWORD_H_CELLS));
  // The egg keeps its shape; if the column would be taller than the grid it shrinks, but never below 110.
  const eggH = Math.max(BUTTON_MIN, Math.min(Math.round(cell * EGG_H_CELLS), gridH - swordH - gapV));
  const eggW = Math.max(BUTTON_MIN, Math.round((eggH * EGG_ART_W) / EGG_ART_H));
  const left = Math.round((worldW - (gridW + gap + colW)) / 2);
  const top = Math.round(BOARD_GRID_TOP + (availH - gridH) / 2);
  const grid: GridLayout = { cols, rows, cell, left, top };
  const colX = left + gridW + gap + colW / 2;
  const colH = swordH + gapV + eggH;
  const colTop = top + (gridH - colH) / 2;
  return {
    grid,
    sword: { x: colX, y: colTop + swordH / 2, w: colW, h: swordH },
    egg: { x: colX, y: colTop + swordH + gapV + eggH / 2, w: eggW, h: eggH },
    eggScale: eggH / EGG_ART_H,
    enemyX: left + (gridW + gap + colW) / 2,
    enemyY: ENEMY_ROW_Y,
    face: { x: FACE_X, y: FACE_Y, w: FACE_SIZE, h: FACE_SIZE },
    starX: STAR_TOTAL_X,
    starY: STAR_TOTAL_Y,
    versionX: worldW - 20,
    versionY: WORLD_H - 16,
  };
}

/**
 * Spots for `count` fighters inside `area`: a tidy block of rows, centered, each spot's cell no bigger than `cellMax`.
 * Returns the centers and the side of one cell.
 */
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

/** X of the n-th of `count` items centered in a row `spacing` apart. */
export function rowCenterX(worldW: number, count: number, n: number, spacing: number): number {
  return worldW / 2 + (n - (count - 1) / 2) * spacing;
}
