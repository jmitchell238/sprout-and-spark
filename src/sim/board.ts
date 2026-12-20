/**
 * The merge board. Pure: no Phaser, no DOM, no clock, no Math.random. Every function takes a board and returns a
 * new board plus events for the renderer to animate. Randomness comes in as an `rng` function (see rng.ts).
 */

/** A creature on the board. `kind` is an element id ('fire') or a hybrid id ('steam'). */
export interface Piece {
  kind: string;
  level: number;
  /** True for a creature that hatched from a lucky egg (the renderer sparkles it). */
  lucky?: boolean;
}

export type Cell = Piece | null;

export interface Board {
  cols: number;
  rows: number;
  /** Row-major: index = row * cols + col. */
  cells: Cell[];
}

export interface MixRule {
  a: string;
  b: string;
  result: string;
}

export interface Rules {
  maxLevel: number;
  mixes: MixRule[];
  /** What two identical top-level creatures earn when they graduate (see `combine`). */
  graduate: { stars: number; luckyEggs: number };
  egg: {
    levelBelowBest: number;
    minLevel: number;
    luckyChance: number;
    luckyLevelBonus: number;
    /** Elements that can hatch, in a fixed order, with their weight. */
    elements: { id: string; weight: number }[];
  };
}

/** Best level reached so far for each element (a missing element counts as 1). */
export type BestLevels = Record<string, number>;

export type BoardEvent =
  | { type: 'hatch'; index: number; kind: string; level: number; lucky: boolean }
  | { type: 'merge'; from: number; to: number; kind: string; level: number; chain: boolean }
  /** In a mix, a is the creature that hopped (at from) and b the one it joined (at to). */
  | { type: 'mix'; from: number; to: number; a: string; b: string; kind: string; level: number }
  /**
   * A stuck board was rescued: the creature at `index` changed into `kind` at `level` (a copy of another creature, so
   * a match now exists). When `cleared` is true nothing could match, so the cell was emptied and kind/level are what
   * it held before.
   */
  | { type: 'rescue'; index: number; kind: string; level: number; cleared: boolean }
  /**
   * Two identical top-level creatures (same kind, level == maxLevel) graduated: both cells (`from` and `to`) are now
   * empty and the kind becomes a champion. `level` is the top level. The reward lucky eggs follow as hatch events.
   */
  | { type: 'graduate'; from: number; to: number; kind: string; level: number }
  /** A creature was dragged into an empty cell: it now sits at `to` and `from` is empty. Nothing new was made. */
  | { type: 'move'; from: number; to: number };

export interface BoardResult {
  board: Board;
  events: BoardEvent[];
  /**
   * Lucky eggs a graduation earned that were NOT hatched: all of them when no rng was given to tapMerge/dragMerge,
   * or the ones that did not fit into the two freed cells. Only present when above 0; the caller keeps them
   * (the game adds them to the saved gift eggs for the next egg press).
   */
  pendingLucky?: number;
}

export function createBoard(cols: number, rows: number): Board {
  return { cols, rows, cells: Array.from({ length: cols * rows }, () => null) };
}

export function emptyCount(board: Board): number {
  return board.cells.filter((c) => c === null).length;
}

/** Make the board bigger (or equal), keeping every piece in the same row and column. */
export function resizeBoard(board: Board, cols: number, rows: number): Board {
  const next = createBoard(Math.max(cols, board.cols), Math.max(rows, board.rows));
  for (let i = 0; i < board.cells.length; i++) {
    const row = Math.floor(i / board.cols);
    const col = i % board.cols;
    next.cells[row * next.cols + col] = board.cells[i]!;
  }
  return next;
}

/** The grid size for a fight level: the start size, then each growth step whose level has been reached. */
export function gridForFightLevel(
  start: { cols: number; rows: number },
  growth: { atFightLevel: number; cols: number; rows: number }[],
  fightLevel: number,
): { cols: number; rows: number } {
  let size = { cols: start.cols, rows: start.rows };
  for (const g of growth) if (fightLevel >= g.atFightLevel) size = { cols: g.cols, rows: g.rows };
  return size;
}

function sameKind(a: Piece, b: Piece): boolean {
  return a.kind === b.kind && a.level === b.level;
}

function distSq(board: Board, i: number, j: number): number {
  const dr = Math.floor(i / board.cols) - Math.floor(j / board.cols);
  const dc = (i % board.cols) - (j % board.cols);
  return dr * dr + dc * dc;
}

function mixResult(rules: Rules, a: Piece, b: Piece): string | null {
  if (a.level !== b.level || a.level + 1 > rules.maxLevel) return null;
  if (a.kind === b.kind) return null;
  const rule = rules.mixes.find((m) => (m.a === a.kind && m.b === b.kind) || (m.a === b.kind && m.b === a.kind));
  return rule ? rule.result : null;
}

/** Two identical creatures combine at every level; at the top level they graduate instead of making a higher one. */
function canMergeSame(_rules: Rules, a: Piece, b: Piece): boolean {
  return sameKind(a, b);
}

/** The nearest cell (not `index`) that has the same creature. Ties go to the lower index. */
export function findMatch(board: Board, index: number, rules: Rules): number | null {
  const me = board.cells[index];
  if (!me) return null;
  let best: number | null = null;
  let bestD = Infinity;
  for (let j = 0; j < board.cells.length; j++) {
    const other = board.cells[j];
    if (j === index || !other || !canMergeSame(rules, me, other)) continue;
    const d = distSq(board, index, j);
    if (d < bestD) {
      best = j;
      bestD = d;
    }
  }
  return best;
}

/** The nearest cell that mixes with `index` (different element, same level, listed in the mixes). */
export function findMix(board: Board, index: number, rules: Rules): number | null {
  const me = board.cells[index];
  if (!me) return null;
  let best: number | null = null;
  let bestD = Infinity;
  for (let j = 0; j < board.cells.length; j++) {
    const other = board.cells[j];
    if (j === index || !other || mixResult(rules, me, other) === null) continue;
    const d = distSq(board, index, j);
    if (d < bestD) {
      best = j;
      bestD = d;
    }
  }
  return best;
}

/** True when tapping this cell would do something (the renderer glows these softly). */
export function canTap(board: Board, index: number, rules: Rules): boolean {
  return findMatch(board, index, rules) !== null || findMix(board, index, rules) !== null;
}

/** True when the board is full and nothing can merge or mix, so the child cannot do anything but press the egg. */
export function isStuck(board: Board, rules: Rules): boolean {
  if (board.cells.some((c) => c === null)) return false;
  for (let i = 0; i < board.cells.length; i++) if (canTap(board, i, rules)) return false;
  return true;
}

/**
 * Get a stuck board moving again. The lowest creature (ties: lowest index) becomes an exact copy of the lowest OTHER
 * creature below the top level (ties: nearest, then lowest index), so a match exists. If no other creature is below
 * the top level, the lowest one is removed instead so an egg can hatch. A board that is not stuck is unchanged.
 */
export function rescueBoard(board: Board, rules: Rules): BoardResult {
  if (!isStuck(board, rules)) return { board, events: [] };
  let chosen = -1;
  for (let i = 0; i < board.cells.length; i++) {
    const p = board.cells[i]!;
    if (chosen < 0 || p.level < board.cells[chosen]!.level) chosen = i;
  }
  if (chosen < 0) return { board, events: [] };
  let target = -1;
  for (let j = 0; j < board.cells.length; j++) {
    if (j === chosen) continue;
    const p = board.cells[j]!;
    if (p.level >= rules.maxLevel) continue;
    if (target < 0) {
      target = j;
      continue;
    }
    const t = board.cells[target]!;
    if (p.level < t.level || (p.level === t.level && distSq(board, chosen, j) < distSq(board, chosen, target))) target = j;
  }
  const cells = board.cells.slice();
  const old = board.cells[chosen]!;
  if (target < 0) {
    cells[chosen] = null;
    return { board: { ...board, cells }, events: [{ type: 'rescue', index: chosen, kind: old.kind, level: old.level, cleared: true }] };
  }
  const t = board.cells[target]!;
  cells[chosen] = { kind: t.kind, level: t.level };
  return { board: { ...board, cells }, events: [{ type: 'rescue', index: chosen, kind: t.kind, level: t.level, cleared: false }] };
}

function pickElement(rules: Rules, rng: () => number): string {
  const list = rules.egg.elements.filter((e) => e.weight > 0);
  const total = list.reduce((sum, e) => sum + e.weight, 0);
  if (list.length === 0 || total <= 0) throw new Error('no element can hatch');
  let roll = rng() * total;
  for (const e of list) {
    roll -= e.weight;
    if (roll < 0) return e.id;
  }
  return list[list.length - 1]!.id;
}

/** Level an egg of this element hatches at: best minus the gap, at least the minimum, capped at the top level. */
export function eggLevel(element: string, best: BestLevels, rules: Rules, lucky: boolean): number {
  const base = Math.max(rules.egg.minLevel, (best[element] ?? 1) - rules.egg.levelBelowBest);
  return Math.min(rules.maxLevel, base + (lucky ? rules.egg.luckyLevelBonus : 0));
}

/**
 * One egg button press: every empty cell gets a hatched creature, in row-major order. `forceLucky` (default 0) makes
 * the first that many hatches lucky (saved gift eggs). The lucky roll is still drawn, so the rng use does not change.
 */
export function spawnEggs(board: Board, rng: () => number, best: BestLevels, rules: Rules, forceLucky = 0): BoardResult {
  const cells = board.cells.slice();
  const events: BoardEvent[] = [];
  let forced = Math.max(0, Math.floor(forceLucky));
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== null) continue;
    const kind = pickElement(rules, rng);
    let lucky = rng() < rules.egg.luckyChance;
    if (forced > 0) {
      forced--;
      lucky = true;
    }
    const level = eggLevel(kind, best, rules, lucky);
    cells[i] = lucky ? { kind, level, lucky: true } : { kind, level };
    events.push({ type: 'hatch', index: i, kind, level, lucky });
  }
  return { board: { ...board, cells }, events };
}

/**
 * The free gift for a fight that was too weak: one lucky egg hatches in the first empty cell. A full board gets the
 * same board and no events (the caller then keeps the egg for the next egg press).
 */
export function giftLuckyEgg(board: Board, rng: () => number, best: BestLevels, rules: Rules): BoardResult {
  const index = board.cells.findIndex((c) => c === null);
  if (index < 0) return { board, events: [] };
  const kind = pickElement(rules, rng);
  const level = eggLevel(kind, best, rules, true);
  const cells = board.cells.slice();
  cells[index] = { kind, level, lucky: true };
  return { board: { ...board, cells }, events: [{ type: 'hatch', index, kind, level, lucky: true }] };
}

/** Hatch one lucky egg into the (empty) cell `index`. */
function hatchLuckyAt(cells: Cell[], index: number, rng: () => number, best: BestLevels, rules: Rules): BoardEvent {
  const kind = pickElement(rules, rng);
  const level = eggLevel(kind, best, rules, true);
  cells[index] = { kind, level, lucky: true };
  return { type: 'hatch', index, kind, level, lucky: true };
}

/** Optional extras for tapMerge/dragMerge: the rng and best levels needed to hatch graduation lucky eggs right away. */
export interface GraduateHatch {
  rng: () => number;
  best?: BestLevels;
}

/**
 * Combine the pieces at `from` and `to`; the result lands at `to`. Returns null when they cannot combine.
 * Two identical creatures at the top level GRADUATE: both cells are emptied, a 'graduate' event is emitted and
 * `rules.graduate.luckyEggs` lucky eggs hatch into the freed cells (`to` first, then `from`) when `hatch` is given;
 * eggs that are not hatched (no `hatch`, or more eggs than freed cells) come back as `pendingLucky`.
 */
function combine(board: Board, from: number, to: number, rules: Rules, hatch?: GraduateHatch): BoardResult | null {
  const a = board.cells[from];
  const b = board.cells[to];
  if (!a || !b || from === to) return null;
  const events: BoardEvent[] = [];
  const cells = board.cells.slice();
  if (canMergeSame(rules, a, b)) {
    if (a.level >= rules.maxLevel) {
      cells[from] = null;
      cells[to] = null;
      events.push({ type: 'graduate', from, to, kind: a.kind, level: a.level });
      const eggs = Math.max(0, Math.floor(rules.graduate.luckyEggs));
      let hatched = 0;
      if (hatch) for (const cell of [to, from]) if (hatched < eggs) {
        events.push(hatchLuckyAt(cells, cell, hatch.rng, hatch.best ?? {}, rules));
        hatched++;
      }
      const pendingLucky = eggs - hatched;
      return pendingLucky > 0 ? { board: { ...board, cells }, events, pendingLucky } : { board: { ...board, cells }, events };
    }
    cells[from] = null;
    cells[to] = { kind: a.kind, level: a.level + 1 };
    events.push({ type: 'merge', from, to, kind: a.kind, level: a.level + 1, chain: false });
  } else {
    const result = mixResult(rules, a, b);
    if (result === null) return null;
    cells[from] = null;
    cells[to] = { kind: result, level: a.level + 1 };
    events.push({ type: 'mix', from, to, a: a.kind, b: b.kind, kind: result, level: a.level + 1 });
  }
  // No automatic chains (James, 2026-12-19): a new match waits for the child's own tap.
  return { board: { ...board, cells }, events };
}

/**
 * Tap a creature: its nearest match hops over and they become one creature a level higher at the tapped cell (two
 * identical top-level creatures graduate instead, see `combine`). With no match, the nearest creature it mixes with
 * is used. Nothing to do gives the same board. Pass `hatch` to hatch graduation lucky eggs in the same call;
 * without it they are returned as `pendingLucky`.
 */
export function tapMerge(board: Board, index: number, rules: Rules, hatch?: GraduateHatch): BoardResult {
  const partner = findMatch(board, index, rules) ?? findMix(board, index, rules);
  if (partner === null) return { board, events: [] };
  // The partner hops to the tapped cell, so the result lands where the child tapped.
  return combine(board, partner, index, rules, hatch) ?? { board, events: [] };
}

/** Drag one creature onto another. Same rules as a tap, but the child picks the partner. */
export function dragMerge(board: Board, from: number, to: number, rules: Rules, hatch?: GraduateHatch): BoardResult {
  return combine(board, from, to, rules, hatch) ?? { board, events: [] };
}

/** Drag a creature into an empty cell. Anything else (occupied or same cell, empty source, out of range) is a no-op. */
export function moveTo(board: Board, from: number, to: number): BoardResult {
  const n = board.cells.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return { board, events: [] };
  const piece = board.cells[from];
  if (!piece || board.cells[to] !== null) return { board, events: [] };
  const cells = board.cells.slice();
  cells[from] = null;
  cells[to] = piece;
  return { board: { ...board, cells }, events: [{ type: 'move', from, to }] };
}

/** The creature kinds that graduated in these events (each once, in order). They become champions. */
export function graduatedKinds(events: BoardEvent[]): string[] {
  const out: string[] = [];
  for (const ev of events) if (ev.type === 'graduate' && !out.includes(ev.kind)) out.push(ev.kind);
  return out;
}

/** Raise the best levels for any element reached in these events. Hybrids are not tracked here. */
export function updateBest(best: BestLevels, events: BoardEvent[], rules: Rules): BestLevels {
  const next = { ...best };
  const pure = new Set(rules.egg.elements.map((e) => e.id));
  for (const ev of events) {
    if ((ev.type === 'hatch' || ev.type === 'merge' || (ev.type === 'rescue' && !ev.cleared)) && pure.has(ev.kind)) next[ev.kind] = Math.max(next[ev.kind] ?? 1, ev.level);
  }
  return next;
}

/** Every distinct creature (kind and level) the events made, in order, for the collection book. */
export function creaturesMade(events: BoardEvent[]): { kind: string; level: number }[] {
  const out: { kind: string; level: number }[] = [];
  for (const ev of events) {
    if (ev.type === 'move' || ev.type === 'graduate' || (ev.type === 'rescue' && ev.cleared)) continue;
    if (!out.some((c) => c.kind === ev.kind && c.level === ev.level)) out.push({ kind: ev.kind, level: ev.level });
  }
  return out;
}
