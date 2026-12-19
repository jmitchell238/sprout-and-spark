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
  titleX: number;
  titleY: number;
  versionX: number;
  versionY: number;
}

export const BOARD_TITLE_Y = 80;
export const BOARD_GRID_TOP = 170;
export const BOARD_BOTTOM = 1160;
export const BOARD_CELL_MAX = 300;
/** The egg art is drawn at this size (world units) and scaled by `eggScale`. */
export const EGG_ART_W = 240;
export const EGG_ART_H = 300;
const BOARD_MARGIN = 60;
const EGG_W_CELLS = 1.2;
const EGG_H_CELLS = 1.5;
const GAP_CELLS = 0.3;
const EGG_MIN = 110;

/**
 * Grid and egg button for a world `worldW` wide (and 1200 high). Cells grow to fill the space below the title (up to 300).
 * The grid and the egg together are centered across and down; the egg sits to the right of the grid. The title is
 * centered at the top, the version tag is in the bottom-right corner.
 */
export function boardLayout(worldW: number, cols: number, rows: number): BoardLayout & { eggScale: number } {
  const availH = BOARD_BOTTOM - BOARD_GRID_TOP;
  const byWidth = Math.floor((worldW - 2 * BOARD_MARGIN) / (cols + EGG_W_CELLS + GAP_CELLS));
  const cell = Math.max(1, Math.min(BOARD_CELL_MAX, Math.floor(availH / rows), byWidth));
  const gridW = cell * cols;
  const gridH = cell * rows;
  const gap = Math.round(cell * GAP_CELLS);
  const eggW = Math.max(EGG_MIN, Math.round(cell * EGG_W_CELLS));
  const eggH = Math.max(EGG_MIN, Math.round(cell * EGG_H_CELLS));
  const left = Math.round((worldW - (gridW + gap + eggW)) / 2);
  const top = Math.round(BOARD_GRID_TOP + (availH - gridH) / 2);
  const grid: GridLayout = { cols, rows, cell, left, top };
  return {
    grid,
    egg: { x: left + gridW + gap + eggW / 2, y: top + gridH / 2, w: eggW, h: eggH },
    eggScale: eggH / EGG_ART_H,
    titleX: worldW / 2,
    titleY: BOARD_TITLE_Y,
    versionX: worldW - 20,
    versionY: WORLD_H - 16,
  };
}

/** X of the n-th of `count` items centered in a row `spacing` apart. */
export function rowCenterX(worldW: number, count: number, n: number, spacing: number): number {
  return worldW / 2 + (n - (count - 1) / 2) * spacing;
}
