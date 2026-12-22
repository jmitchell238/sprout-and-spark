/**
 * The daily gift: one lucky egg per player per local calendar day. Pure: the date is passed in (platform/today.ts).
 * Nothing counts days or streaks, and missed days do not pile up.
 */
import { giftLuckyEgg, type Board, type BoardEvent, type Rules } from '../sim/board';
import type { SaveData } from './types';

/** Ready on any day other than the last claimed one, so a clock set back or forward never locks a child out. */
export function giftReady(lastGift: string, today: string): boolean {
  return lastGift !== today;
}

export interface GiftClaim {
  /** The save with the day marked (and the egg kept, when the board is full). The board is not written into it. */
  save: SaveData;
  board: Board;
  events: BoardEvent[];
  /** The board was full: the egg waits for the next egg press. */
  kept: boolean;
}

/** Claim today's gift, or null when it was already claimed. The day and the egg belong in one persisted save. */
export function claimGift(save: SaveData, board: Board, today: string, rng: () => number, rules: Rules): GiftClaim | null {
  if (!giftReady(save.lastGift, today)) return null;
  const gift = giftLuckyEgg(board, rng, save.best, rules);
  const kept = gift.events.length === 0;
  return {
    save: { ...save, lastGift: today, luckyEggs: save.luckyEggs + (kept ? 1 : 0) },
    board: gift.board,
    events: gift.events,
    kept,
  };
}
