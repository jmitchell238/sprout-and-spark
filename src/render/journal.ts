/**
 * Pure model and layout of the book's journal page, the open storybook about one character (no Phaser, so it can be
 * tested in plain Node): whose page it is, which the arrows go to, and where everything sits.
 */
import type { GameData, JournalFile } from '../data/schema';
import { pieceFightPower } from '../sim/fight';
import type { FightRules } from '../sim/rules';
import { artKey } from './artKey';
import { slotFound, type BookCreature, type BookPage, type BookSlot } from './book';
import { WORLD_H, type Rect } from './feel';

/** The name and story of the character in this slot (the start-up check guarantees there is one). */
export function slotEntry(data: GameData, slot: BookSlot): JournalFile['entries'][string] {
  return data.journal.entries[artKey(slot.kind, slot.level)!]!;
}

export interface JournalPos {
  page: number;
  slot: number;
}

/** Every slot of every page, in book order. */
export function journalOrder(pages: readonly BookPage[]): JournalPos[] {
  return pages.flatMap((p, page) => p.slots.map((_, slot) => ({ page, slot })));
}

/** The arrows show only when there are at least two found characters to turn between. */
export function journalArrows(pages: readonly BookPage[], found: ReadonlySet<string>): boolean {
  return pages.reduce((n, p) => n + p.slots.filter((s) => slotFound(s, found)).length, 0) >= 2;
}

/** The next (`dir` 1) or previous (-1) found character from `from`, wrapping at the ends; null when none is found. */
export function journalStep(pages: readonly BookPage[], found: ReadonlySet<string>, from: JournalPos, dir: 1 | -1): JournalPos | null {
  const order = journalOrder(pages);
  const at = order.findIndex((p) => p.page === from.page && p.slot === from.slot);
  for (let i = 1; i <= order.length; i++) {
    const next = order[(((at + dir * i) % order.length) + order.length) % order.length]!;
    if (slotFound(pages[next.page]!.slots[next.slot]!, found)) return next;
  }
  return null;
}

/** What this creature hits harder in a fight, from the strength wheel. Mixes and giants have no such strength. */
export function strongAgainst(data: GameData, kind: string): BookCreature[] {
  const element = data.elements.elements.find((e) => e.id === kind);
  return element ? [{ kind: element.beats, level: 1 }] : [];
}

// ---------------------------------------------------------------- stats

/** The sword number is power times this: not a balance number, it only keeps a level-1 mix (power 1.5) whole. */
const HIT_PER_POWER = 2;

/** The two numbers on a character's page: how hard he hits, and the health he really has in a fight. */
export function journalStats(rules: FightRules, piece: { kind: string; level: number; champion?: boolean; mega?: number }): { hit: number; health: number } {
  const power = pieceFightPower(piece, rules);
  return { hit: Math.round(power * HIT_PER_POWER), health: Math.round(power * rules.fight.fightSeconds) };
}

/** A whole number with commas at the thousands, the same on every device. */
export function formatStat(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
}

/** The stats' letter size, the same on every page. */
export const STAT_SIZE = 56;
/** The sword and the heart fit squares this big. */
export const STAT_SWORD = 84;
export const STAT_HEART = 80;
/** Between a picture and its number, and between the two pairs. */
const STAT_GAP = 8;
const STAT_PAIR_GAP = 30;

/** The row's width, and the middle of each of its four parts measured from the middle of the row. */
export function journalStatsRow(hitW: number, healthW: number): { width: number; sword: number; hit: number; heart: number; health: number } {
  const width = STAT_SWORD + STAT_GAP + hitW + STAT_PAIR_GAP + STAT_HEART + STAT_GAP + healthW;
  const sword = -width / 2 + STAT_SWORD / 2;
  const hit = sword + STAT_SWORD / 2 + STAT_GAP + hitW / 2;
  const heart = hit + hitW / 2 + STAT_PAIR_GAP + STAT_HEART / 2;
  const health = heart + STAT_HEART / 2 + STAT_GAP + healthW / 2;
  return { width, sword, hit, heart, health };
}

// ---------------------------------------------------------------- layout

/** The story's letter size, the same on every page. */
export const DESC_SIZE = 56;
export const JOURNAL_NAME_MAX = 88;
export const JOURNAL_BUTTON = 120;
/** One recipe picture on the journal page, the plus sign's width and the gap beside it. */
export const JOURNAL_ICON = 130;
export const JOURNAL_PLUS = 64;
export const JOURNAL_ICON_GAP = 14;

const BOOK_MAX_W = 1480;
const BOOK_H = 1110;
/** Room beside the book for an arrow. */
const SIDE = 150;
const PAGE_PAD = 36;
const PICTURE_MAX = 560;

export interface JournalLayout {
  book: Rect;
  leftPage: Rect;
  rightPage: Rect;
  close: Rect;
  prev: Rect;
  next: Rect;
  // Left page.
  picture: Rect;
  /** Where a champion's (or a Mega 8 giant's) crown goes on a still picture. */
  crown: Rect;
  levelBadge: Rect;
  /** Mega stars, for a found giant. */
  stars?: Rect;
  /** The sword and heart numbers, for a found character. */
  stats?: Rect;
  // Right page.
  name: Rect;
  text?: Rect;
  strong?: Rect;
  recipe: Rect;
}

/** A box from its top edge. */
const box = (x: number, top: number, w: number, h: number): Rect => ({ x, y: top + h / 2, w, h });

export function journalLayout(worldW: number, what: { found: boolean; giant: boolean; strong: boolean }): JournalLayout {
  const bookW = Math.min(BOOK_MAX_W, worldW - 2 * SIDE);
  const book: Rect = { x: worldW / 2, y: WORLD_H / 2, w: bookW, h: BOOK_H };
  const top = book.y - BOOK_H / 2;
  const pageW = bookW / 2;
  const leftPage: Rect = { x: book.x - pageW / 2, y: book.y, w: pageW, h: BOOK_H };
  const rightPage: Rect = { x: book.x + pageW / 2, y: book.y, w: pageW, h: BOOK_H };
  const sideX = bookW / 2 + SIDE / 2;
  const button = (x: number, y: number): Rect => ({ x, y, w: JOURNAL_BUTTON, h: JOURNAL_BUTTON });
  const inner = pageW - 2 * PAGE_PAD;

  const size = Math.min(PICTURE_MAX, inner);
  const picture = box(leftPage.x, top + 270, size, size);
  const badge = 132;
  const pictureBottom = picture.y + size / 2;

  const right = rightPage.x;
  const name = box(right, top + 40, inner, 210);
  const text = box(right, top + 272, inner, what.strong ? 478 : 600);
  const recipe: Rect = { x: right, y: what.found ? top + 990 : book.y, w: Math.min(inner, 2 * JOURNAL_ICON + JOURNAL_PLUS + 2 * JOURNAL_ICON_GAP), h: 170 };

  return {
    book,
    leftPage,
    rightPage,
    close: button(book.x + sideX, top + JOURNAL_BUTTON / 2 + 10),
    prev: button(book.x - sideX, book.y),
    next: button(book.x + sideX, book.y),
    picture,
    crown: box(leftPage.x, top + 110, 190, 170),
    levelBadge: { x: picture.x + size / 2 - badge / 2, y: pictureBottom - badge / 2, w: badge, h: badge },
    ...(what.found && what.giant ? { stars: box(leftPage.x, pictureBottom + 40, inner, 70) } : {}),
    // Below the stars' place on every page, so it never moves.
    ...(what.found ? { stats: box(leftPage.x, top + 955, pageW - 48, 100) } : {}),
    name,
    ...(what.found ? { text } : {}),
    ...(what.found && what.strong ? { strong: box(right, top + 762, inner, 130) } : {}),
    recipe,
  };
}
