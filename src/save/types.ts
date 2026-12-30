import type { BestLevels, Board, Cell, Piece } from '../sim/board';
import { REQUEST_TYPES, type Request, type RequestSlots } from '../sim/requests';

export const SAVE_VERSION = 1;

/** One player's save. `board` is null until the first board is stored (the scene then makes a fresh one). */
export interface SaveData {
  version: typeof SAVE_VERSION;
  /** Best level reached per element. */
  best: BestLevels;
  /** Creatures found, as "kind:level" (for the book). */
  found: string[];
  fightLevel: number;
  stars: number;
  /** Gold coins (no real money): earned in fights, and by selling creatures. */
  coins: number;
  /** Gift lucky eggs waiting for the next egg press (a too-weak fight on a full board). */
  luckyEggs: number;
  /** Local date ('YYYY-MM-DD') the daily gift was last claimed; '' when never. */
  lastGift: string;
  /** Creature kinds (element or hybrid id) that have become champions, for the book's gold badge. */
  champions: string[];
  /** Best Mega level reached per giant kind, for the book's stars. */
  mega: Record<string, number>;
  /** Which world the player is in (1 and up). */
  world: number;
  /** The furthest world reached: the book shows the pages of these. */
  worldsSeen: number;
  board: Board | null;
  /** The friends' requests: easy, medium, big. A slot is null until that friend has arrived. */
  requests: RequestSlots;
  /** Requests collected over the player's whole life. */
  requestsDone: number;
  /** Merges made, counted up to when the last friend arrives. */
  friendMerges: number;
  /** Fights lost in a row at this fight level: each makes that team a little weaker (data/fightcurve.json). */
  losses: number;
  /** Big Hatches done over the player's whole life. */
  hatches: number;
  /** The baby giants he got from them (giant ids), oldest first. */
  buddies: string[];
  /** The worlds he has been in and is away from, by world number (src/save/places.ts). */
  places: Record<string, Place>;
}

/** What stays behind in a world. */
export type Place = Pick<SaveData, 'board' | 'best' | 'coins' | 'fightLevel' | 'losses' | 'requests'>;

export function defaultSave(): SaveData {
  return { version: SAVE_VERSION, best: {}, found: [], fightLevel: 1, stars: 0, coins: 0, luckyEggs: 0, lastGift: '', champions: [], mega: {}, world: 1, worldsSeen: 1, board: null, requests: [null, null, null], requestsDone: 0, friendMerges: 0, losses: 0, hatches: 0, buddies: [], places: {} };
}

const MAX_SIDE = 12;
const MAX_LEVEL = 99;
/** The top Mega level; must equal `mega.max` in data/secret.json (a test checks). */
export const MAX_MEGA = 8;
/** How many worlds there are; must equal the list in data/worlds.json (a test checks). */
export const WORLD_COUNT = 12;
/** Keys that must never be written into a plain object from stored data. */
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function wholeNumber(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** A stored Mega level: floored and capped, or 0 when it is not a usable number. */
function readMega(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(MAX_MEGA, Math.floor(value)) : 0;
}

/** A real calendar date written 'YYYY-MM-DD', or ''. */
function readDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const time = new Date(Date.UTC(y, m - 1, d));
  return time.getUTCFullYear() === y && time.getUTCMonth() === m - 1 && time.getUTCDate() === d ? value : '';
}

function readCell(value: unknown): Cell | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const level = wholeNumber(value.level, 1, MAX_LEVEL);
  if (typeof value.kind !== 'string' || value.kind === '' || level === null) return undefined;
  const piece: Piece = { kind: value.kind, level };
  if (value.lucky === true) piece.lucky = true;
  if (value.champion === true) piece.champion = true;
  const mega = readMega(value.mega);
  if (mega >= 1) piece.mega = mega;
  return piece;
}

/**
 * A stored board, or null when it is missing or its cols/rows/cells length do not make sense (the scene then starts a
 * fresh one). A single unreadable cell only becomes an empty cell.
 */
export function readBoard(value: unknown): Board | null {
  if (!isRecord(value)) return null;
  const cols = wholeNumber(value.cols, 1, MAX_SIDE);
  const rows = wholeNumber(value.rows, 1, MAX_SIDE);
  if (cols === null || rows === null || !Array.isArray(value.cells) || value.cells.length !== cols * rows) return null;
  const cells: Cell[] = [];
  for (const raw of value.cells as unknown[]) {
    const cell = readCell(raw);
    cells.push(cell === undefined ? null : cell); // one unreadable cell becomes empty; the rest of the board is kept
  }
  return { cols, rows, cells };
}

/** A stored request, or null when it does not make sense (a fresh one takes its place). */
function readRequest(value: unknown): Request | null {
  if (!isRecord(value)) return null;
  const type = REQUEST_TYPES.find((t) => t === value.type);
  const level = wholeNumber(value.level, 0, 1_000_000);
  const count = wholeNumber(value.count, 1, 99);
  const progress = wholeNumber(value.progress, 0, 999);
  if (!type || typeof value.kind !== 'string' || !/^[a-z0-9_]*$/.test(value.kind) || level === null || count === null || progress === null) return null;
  const face = typeof value.face === 'string' && /^[a-z0-9_]+:\d+$/.test(value.face) ? value.face : '';
  return { type, kind: value.kind, level, count, progress: Math.min(progress, count), face };
}

/**
 * Turn anything that was stored into a complete save: missing or broken fields get their defaults, so older or
 * partial saves still load. Returns null only when the value is not an object at all.
 */
export function migrateSave(raw: unknown): SaveData | null {
  if (!isRecord(raw)) return null;
  const save = defaultSave();
  if (isRecord(raw.best)) {
    for (const [kind, level] of Object.entries(raw.best)) {
      const n = wholeNumber(level, 1, MAX_LEVEL);
      if (n !== null) save.best[kind] = n;
    }
  }
  if (Array.isArray(raw.found)) {
    const seen = new Set<string>();
    for (const item of raw.found as unknown[]) {
      if (typeof item === 'string' && /^[a-z0-9_]+:\d+$/.test(item) && !seen.has(item)) {
        seen.add(item);
        save.found.push(item);
      }
    }
  }
  if (Array.isArray(raw.champions)) {
    for (const item of raw.champions as unknown[]) {
      if (typeof item === 'string' && /^[a-z0-9_]+$/.test(item) && !save.champions.includes(item)) save.champions.push(item);
    }
  }
  if (isRecord(raw.mega)) {
    for (const [kind, level] of Object.entries(raw.mega)) {
      const n = readMega(level);
      if (n >= 1 && /^[a-z0-9_]+$/.test(kind) && !UNSAFE_KEYS.includes(kind)) save.mega[kind] = n;
    }
  }
  save.fightLevel = wholeNumber(raw.fightLevel, 1, 1_000_000) ?? 1;
  save.stars = wholeNumber(raw.stars, 0, 1_000_000_000) ?? 0;
  save.coins = wholeNumber(raw.coins, 0, 1_000_000_000) ?? 0;
  save.luckyEggs = wholeNumber(raw.luckyEggs, 0, 1_000_000) ?? 0;
  save.lastGift = readDate(raw.lastGift);
  // An unusable world is world 1; one past the last is the last.
  const world = (value: unknown): number => Math.min(WORLD_COUNT, wholeNumber(value, 1, 1_000_000) ?? 1);
  save.world = world(raw.world);
  save.worldsSeen = Math.max(save.world, world(raw.worldsSeen));
  save.board = readBoard(raw.board);
  if (Array.isArray(raw.requests)) save.requests = [readRequest(raw.requests[0]), readRequest(raw.requests[1]), readRequest(raw.requests[2])];
  save.requestsDone = wholeNumber(raw.requestsDone, 0, 1_000_000_000) ?? 0;
  save.friendMerges = wholeNumber(raw.friendMerges, 0, 9) ?? 0;
  save.losses = wholeNumber(raw.losses, 0, 1_000) ?? 0;
  save.hatches = wholeNumber(raw.hatches, 0, 1_000_000) ?? 0;
  if (Array.isArray(raw.buddies)) save.buddies = [...new Set(raw.buddies.filter((b): b is string => typeof b === 'string' && /^[a-z0-9_]+$/.test(b)))].slice(0, 20);
  if (isRecord(raw.places)) {
    for (const [key, stored] of Object.entries(raw.places)) {
      const n = Number(key);
      if (!Number.isInteger(n) || n < 1 || n > WORLD_COUNT || !isRecord(stored) || !readBoard(stored.board)) continue;
      // A place is read just as the save itself is.
      const { board, best, coins, fightLevel, losses, requests } = migrateSave({ ...stored, places: undefined })!;
      save.places[String(n)] = { board, best, coins, fightLevel, losses, requests };
    }
  }
  return save;
}
