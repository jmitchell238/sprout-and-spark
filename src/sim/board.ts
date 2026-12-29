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
  /** True for a champion: two identical top-level creatures merged into one that stays on the board. It never combines. */
  champion?: true;
  /** A giant's Mega level, 1 and up: champions it has eaten. Missing means 0; 0 is never stored. */
  mega?: number;
}

/** The Mega level of a creature (0 when it has none). */
export function megaOf(piece: { mega?: number }): number {
  return piece.mega ?? 0;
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

/** How much a creature sells for (from data/coins.json). */
export interface SellRules {
  perLevelSquared: number;
  mixMultiplier: number;
  champion: number;
}

/** The hidden giant monsters (from data/secret.json). */
export interface SecretRules {
  level: number;
  /** The form that must be found before the other forms and the finale can be made. */
  unlock: string;
  power: number;
  finalePower: number;
  sell: number;
  finaleSell: number;
  /** `a` and `b` are the kinds of the two champions that make the form. */
  forms: { id: string; name: string; a: string; b: string; color: string }[];
  /** Made from any two different forms. */
  finale: { id: string; name: string; color: string };
  /** Mega levels: the most a giant can have, and how much fight power each adds (0.25 = a quarter of the base). */
  mega: { max: number; powerPerLevel: number };
  /** Giant bosses: which fight levels, how strong against a normal level, and how many times a boss win's coins. */
  bosses: { every: number; from: number; strength: number; coins: number };
}

/** Eggs that vary (data/worlds.json, `eggs`): high ones are rare. */
export interface EggMix {
  /** No plain egg hatches above this level (a lucky one is still a level better). */
  topLevel: number;
  /** Eggs come in this many levels, counted down from the best one. */
  spread: number;
  /** Each level is this many times as likely as the one below it. */
  rarer: number;
  /** Share of plain eggs that hatch as the partner of a creature on the board that has none. */
  helper: number;
  /** True: with no two creatures alike on the board, the egg is always a partner (as with Baby Frostadon, see `spawnEggs`). */
  matches?: boolean;
}

export interface Rules {
  maxLevel: number;
  mixes: MixRule[];
  /** Champions (two identical top-level creatures merged into one that stays): fight power is multiplied. */
  champion: { powerMultiplier: number };
  egg: {
    levelBelowBest: number;
    /** Missing: every egg hatches at the best level it can. */
    mix?: EggMix;
    /** A plain egg never hatches above this (missing: the top level). */
    topLevel?: number;
    minLevel: number;
    luckyChance: number;
    luckyLevelBonus: number;
    /** Elements that can hatch, in a fixed order, with their weight. */
    elements: { id: string; weight: number }[];
  };
  /** Missing means there are no secret monsters. */
  secret?: SecretRules;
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
   * Two identical top-level creatures (same kind, level == maxLevel) became a champion: `to` now holds one champion of
   * that kind and `from` is empty. `level` is the top level.
   */
  | { type: 'champion'; from: number; to: number; kind: string; level: number }
  /**
   * Two champions (or two different secret forms) made a secret monster: `to` now holds `kind` and `from` is empty. a is
   * the creature that was dragged (at from) and b the one it joined (at to).
   */
  | { type: 'secret'; from: number; to: number; a: string; b: string; kind: string; level: number; mega?: number }
  /**
   * A giant ate a champion: `to` now holds the giant `kind` at Mega level `mega` and `from` is empty, whichever of the
   * two was dragged. `level` is the secret level and `eaten` the champion's kind.
   */
  | { type: 'mega'; from: number; to: number; kind: string; level: number; mega: number; eaten: string }
  /** A creature was dragged into an empty cell: it now sits at `to` and `from` is empty. Nothing new was made. */
  | { type: 'move'; from: number; to: number }
  /** A creature was sold: its cell is now empty and the child earned `coins`. */
  | { type: 'sell'; from: number; kind: string; level: number; coins: number };

export interface BoardResult {
  board: Board;
  events: BoardEvent[];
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
  if (a.champion || b.champion) return null;
  if (a.level !== b.level || a.level + 1 > rules.maxLevel) return null;
  if (a.kind === b.kind) return null;
  const rule = rules.mixes.find((m) => (m.a === a.kind && m.b === b.kind) || (m.a === b.kind && m.b === a.kind));
  return rule ? rule.result : null;
}

/** True when `kind` is one of the secret monsters (a form or the finale). */
export function isSecret(kind: string, rules: Rules): boolean {
  const s = rules.secret;
  return s !== undefined && (s.finale.id === kind || s.forms.some((f) => f.id === kind));
}

/**
 * The secret monster these two make, or null. Two champions make the form listed for their pair; two different forms
 * make the finale. While not `unlocked`, only the `unlock` form can be made.
 */
export function secretResult(a: Piece, b: Piece, rules: Rules, unlocked: boolean): string | null {
  const s = rules.secret;
  if (!s) return null;
  if (a.champion && b.champion) {
    const form = s.forms.find((f) => (f.a === a.kind && f.b === b.kind) || (f.a === b.kind && f.b === a.kind));
    return form && (unlocked || form.id === s.unlock) ? form.id : null;
  }
  const isForm = (p: Piece): boolean => !p.champion && s.forms.some((f) => f.id === p.kind);
  return unlocked && a.kind !== b.kind && isForm(a) && isForm(b) ? s.finale.id : null;
}

/**
 * The giant after eating: when exactly one of these is a giant below the top Mega level and the other a champion, the
 * giant with one more Mega level. Otherwise null. The order does not matter.
 */
export function megaFeed(a: Piece, b: Piece, rules: Rules): Piece | null {
  const s = rules.secret;
  const aGiant = isSecret(a.kind, rules);
  if (!s || aGiant === isSecret(b.kind, rules)) return null;
  const giant = aGiant ? a : b;
  const food = aGiant ? b : a;
  if (!food.champion || megaOf(giant) >= s.mega.max) return null;
  return { ...giant, mega: megaOf(giant) + 1 };
}

/**
 * Two identical creatures combine at every level; at the top level they make a champion. Champions and secret monsters
 * never combine this way.
 */
function canMergeSame(rules: Rules, a: Piece, b: Piece): boolean {
  return !a.champion && !b.champion && !isSecret(a.kind, rules) && sameKind(a, b);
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
 * Champions and secret monsters are never changed, removed or copied.
 */
export function rescueBoard(board: Board, rules: Rules): BoardResult {
  if (!isStuck(board, rules)) return { board, events: [] };
  let chosen = -1;
  for (let i = 0; i < board.cells.length; i++) {
    const p = board.cells[i]!;
    if (p.champion || isSecret(p.kind, rules)) continue;
    if (chosen < 0 || p.level < board.cells[chosen]!.level) chosen = i;
  }
  if (chosen < 0) return { board, events: [] };
  let target = -1;
  for (let j = 0; j < board.cells.length; j++) {
    if (j === chosen) continue;
    const p = board.cells[j]!;
    if (p.champion || isSecret(p.kind, rules) || p.level >= rules.maxLevel) continue;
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

/** The best level an egg of this element hatches at: best minus the gap, at least the minimum, capped at the top level. */
export function eggLevel(element: string, best: BestLevels, rules: Rules, lucky: boolean): number {
  const base = Math.min(rules.egg.mix?.topLevel ?? rules.egg.topLevel ?? rules.maxLevel, Math.max(rules.egg.minLevel, (best[element] ?? 1) - rules.egg.levelBelowBest));
  return lucky ? luckier(base, element, best, rules) : Math.min(rules.maxLevel, base);
}

/**
 * A lucky egg is a level better. On the later worlds (those with an egg mix) never above what he has made of that element
 * there, so a new world starts at level 1 (James, 2026-12-29).
 */
function luckier(level: number, element: string, best: BestLevels, rules: Rules): number {
  const made = rules.egg.mix ? Math.max(rules.egg.minLevel, best[element] ?? 1) : rules.maxLevel;
  return Math.min(rules.maxLevel, made, level + rules.egg.luckyLevelBonus);
}

/** The level one egg really gets: `eggLevel`, or with an egg mix a roll in which each higher level is rarer. Without a mix no rng is drawn. */
function rollEggLevel(element: string, best: BestLevels, rules: Rules, lucky: boolean, rng: () => number): number {
  const { mix } = rules.egg;
  if (!mix) return eggLevel(element, best, rules, lucky);
  const top = eggLevel(element, best, rules, false);
  const low = Math.max(rules.egg.minLevel, top - mix.spread + 1);
  const weights = Array.from({ length: top - low + 1 }, (_, i) => mix.rarer ** i);
  let roll = rng() * weights.reduce((sum, w) => sum + w, 0);
  let level = low;
  for (const w of weights) {
    roll -= w;
    if (roll < 0 || level === top) break;
    level++;
  }
  return lucky ? luckier(level, element, best, rules) : Math.min(rules.maxLevel, level);
}

/** The creatures on the board an egg could be the missing partner of. */
function lonely(board: Board, best: BestLevels, rules: Rules): { kind: string; level: number }[] {
  const hatches = new Set(rules.egg.elements.filter((e) => e.weight > 0).map((e) => e.id));
  return board.cells.flatMap((c) => {
    if (!c || c.champion || !hatches.has(c.kind) || c.level > eggLevel(c.kind, best, rules, false)) return [];
    const same = board.cells.filter((o) => o && !o.champion && o.kind === c.kind && o.level === c.level).length;
    return same % 2 === 1 ? [{ kind: c.kind, level: c.level }] : [];
  });
}

/** How many saved lucky eggs can be spent now: they wait until every element that hatches here can come out a level up. */
export function savedLucky(saved: number, best: BestLevels, rules: Rules): number {
  const waiting = rules.egg.mix && rules.egg.elements.some((e) => e.weight > 0 && (best[e.id] ?? 1) <= rules.egg.minLevel);
  return waiting ? 0 : saved;
}

/**
 * One egg button press hatches ONE creature, in the first empty cell (row-major order). James, 2026-12-20: one tap, one
 * egg. A board with no empty cell comes back unchanged with no events. `forceLucky` (default 0): when above 0 the single
 * hatch is lucky (a saved gift egg). The lucky roll is still drawn, so the rng use does not change. `bringMatch` (or the
 * world's own `egg.mix.matches`): with no
 * two creatures alike on the board, the egg is the partner of one of them (when an egg can be that).
 */
export function spawnEggs(board: Board, rng: () => number, best: BestLevels, rules: Rules, forceLucky = 0, bringMatch = false): BoardResult {
  const i = board.cells.findIndex((c) => c === null);
  if (i < 0) return { board, events: [] };
  const cells = board.cells.slice();
  const kind = pickElement(rules, rng);
  let lucky = rng() < rules.egg.luckyChance;
  if (Math.floor(forceLucky) > 0) lucky = true;
  let egg = { kind, level: rollEggLevel(kind, best, rules, lucky, rng) };
  // Baby Frostadon, or a world that helps by itself, only steps in when nothing on the board merges.
  const stepsIn = (bringMatch || rules.egg.mix?.matches === true) && !board.cells.some((_, j) => findMatch(board, j, rules) !== null);
  if (stepsIn || (rules.egg.mix && !lucky && rng() < rules.egg.mix.helper)) {
    const wanted = lonely(board, best, rules);
    if (wanted.length > 0) egg = wanted[Math.floor(rng() * wanted.length)]!;
  }
  cells[i] = lucky ? { ...egg, lucky: true } : egg;
  return { board: { ...board, cells }, events: [{ type: 'hatch', index: i, ...egg, lucky }] };
}

/**
 * The free gift for a fight that was too weak: one lucky egg hatches in the first empty cell. A full board gets the
 * same board and no events (the caller then keeps the egg for the next egg press).
 */
export function giftLuckyEgg(board: Board, rng: () => number, best: BestLevels, rules: Rules): BoardResult {
  const index = board.cells.findIndex((c) => c === null);
  if (index < 0) return { board, events: [] };
  const kind = pickElement(rules, rng);
  const level = rollEggLevel(kind, best, rules, true, rng);
  const cells = board.cells.slice();
  cells[index] = { kind, level, lucky: true };
  return { board: { ...board, cells }, events: [{ type: 'hatch', index, kind, level, lucky: true }] };
}

/**
 * Combine the pieces at `from` and `to`; the result lands at `to`. Returns null when they cannot combine.
 * Two identical creatures at the top level make a CHAMPION: `to` holds one champion of that kind (level stays the top
 * level), `from` is emptied, and a 'champion' event is emitted. Champions combine only into secret monsters (see
 * `secretResult`), with a 'secret' event.
 */
function combine(board: Board, from: number, to: number, rules: Rules, secretUnlocked: boolean): BoardResult | null {
  const a = board.cells[from];
  const b = board.cells[to];
  if (!a || !b || from === to) return null;
  const events: BoardEvent[] = [];
  const cells = board.cells.slice();
  const secret = secretResult(a, b, rules, secretUnlocked);
  if (secret !== null) {
    const level = rules.secret!.level;
    // The finale keeps the higher Mega level of its two forms.
    const mega = Math.max(megaOf(a), megaOf(b));
    const extra = mega > 0 ? { mega } : {};
    cells[from] = null;
    cells[to] = { kind: secret, level, ...extra };
    events.push({ type: 'secret', from, to, a: a.kind, b: b.kind, kind: secret, level, ...extra });
  } else if (canMergeSame(rules, a, b)) {
    if (a.level >= rules.maxLevel) {
      cells[from] = null;
      cells[to] = { kind: a.kind, level: a.level, champion: true };
      events.push({ type: 'champion', from, to, kind: a.kind, level: a.level });
      return { board: { ...board, cells }, events };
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
 * identical top-level creatures make a champion instead, see `combine`). With no match, the nearest creature it mixes
 * with is used. Nothing to do gives the same board.
 */
export function tapMerge(board: Board, index: number, rules: Rules): BoardResult {
  const partner = findMatch(board, index, rules) ?? findMix(board, index, rules);
  if (partner === null) return { board, events: [] };
  // The partner hops to the tapped cell, so the result lands where the child tapped.
  return combine(board, partner, index, rules, false) ?? { board, events: [] };
}

/** A giant eats a champion (see `megaFeed`); the giant ends up at `to`. Null when neither can eat the other. */
function feed(board: Board, from: number, to: number, rules: Rules): BoardResult | null {
  const a = board.cells[from];
  const b = board.cells[to];
  if (!a || !b || from === to) return null;
  const giant = megaFeed(a, b, rules);
  if (!giant) return null;
  const cells = board.cells.slice();
  cells[from] = null;
  cells[to] = giant;
  const eaten = isSecret(a.kind, rules) ? b.kind : a.kind;
  return { board: { ...board, cells }, events: [{ type: 'mega', from, to, kind: giant.kind, level: rules.secret!.level, mega: megaOf(giant), eaten }] };
}

/**
 * Drag one creature onto another. Same rules as a tap, but the child picks the partner, and only a drag can make a secret
 * monster or feed one a champion. `secretUnlocked` says the player has already found the unlock form.
 */
export function dragMerge(board: Board, from: number, to: number, rules: Rules, secretUnlocked = false): BoardResult {
  return combine(board, from, to, rules, secretUnlocked) ?? feed(board, from, to, rules) ?? { board, events: [] };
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

/** The creature kinds that became champions in these events (each once, in order). */
export function championKinds(events: BoardEvent[]): string[] {
  const out: string[] = [];
  for (const ev of events) if (ev.type === 'champion' && !out.includes(ev.kind)) out.push(ev.kind);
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

/** The highest Mega level each giant reached in these events. */
export function megaReached(events: BoardEvent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ev of events) {
    if ((ev.type === 'mega' || ev.type === 'secret') && ev.mega !== undefined) out[ev.kind] = Math.max(out[ev.kind] ?? 0, ev.mega);
  }
  return out;
}

/** Every distinct creature (kind and level) the events made, in order, for the collection book. */
export function creaturesMade(events: BoardEvent[]): { kind: string; level: number }[] {
  const out: { kind: string; level: number }[] = [];
  for (const ev of events) {
    if (ev.type === 'move' || ev.type === 'sell' || ev.type === 'champion' || ev.type === 'mega' || (ev.type === 'rescue' && ev.cleared)) continue;
    if (!out.some((c) => c.kind === ev.kind && c.level === ev.level)) out.push({ kind: ev.kind, level: ev.level });
  }
  return out;
}

/** Rules that can price a creature: the board rules plus the sell numbers. */
export type SellableRules = Rules & { sell: SellRules };

/**
 * Coins a creature sells for: level squared (hybrids times the mix multiplier), or a flat amount for a champion or a
 * secret monster (a secret monster adds one champion's price for each Mega level).
 */
export function sellPrice(piece: Piece, rules: SellableRules): number {
  if (rules.secret && isSecret(piece.kind, rules)) {
    const flat = piece.kind === rules.secret.finale.id ? rules.secret.finaleSell : rules.secret.sell;
    return flat + megaOf(piece) * rules.sell.champion;
  }
  if (piece.champion) return rules.sell.champion;
  const hybrid = !rules.egg.elements.some((e) => e.id === piece.kind);
  return Math.round(piece.level * piece.level * rules.sell.perLevelSquared * (hybrid ? rules.sell.mixMultiplier : 1));
}

/** Sell the creature in a cell: the cell is emptied and a 'sell' event says what it was worth. An empty cell is a no-op. */
export function sell(board: Board, cell: number, rules: SellableRules): BoardResult {
  const piece = board.cells[cell];
  if (cell < 0 || cell >= board.cells.length || !piece) return { board, events: [] };
  const cells = board.cells.slice();
  cells[cell] = null;
  return { board: { ...board, cells }, events: [{ type: 'sell', from: cell, kind: piece.kind, level: piece.level, coins: sellPrice(piece, rules) }] };
}
