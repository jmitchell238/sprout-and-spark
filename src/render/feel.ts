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
  | { type: 'hop'; from: number; to: number; kind: string; level: number; mix: boolean; chain: boolean; skipTravel: boolean };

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
      chain: ev.type === 'merge' && ev.chain,
      skipTravel,
    });
  }
  return steps;
}
