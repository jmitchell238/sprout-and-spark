/**
 * Friends' requests as they sit in the save. Each function takes a save and returns the next one, so what an action did
 * and what it did for a friend are always written together.
 */
import {
  advanceRequests,
  avoidFor,
  countMerges,
  fillSlots,
  isDone,
  makeRequest,
  requestReward,
  SLOT_COUNT,
  type Action,
  type RequestSlots,
  type RequestSnapshot,
  type Reward,
} from '../sim/requests';
import type { FightRules } from '../sim/rules';
import type { SaveData } from './types';

/** Merges are counted no further: by then all three friends are there. */
export const MAX_FRIEND_MERGES = 9;

/**
 * How many friends are here. A new player meets them one at a time as he merges; a save that was already well on its
 * way before there were friends has all three at once.
 */
export function friendsAwake(save: SaveData, merges: number[] = [3, 6, 9]): number {
  const playedBefore = save.fightLevel >= 4 || save.found.length >= 10 || Object.values(save.best).some((level) => level >= 5);
  if (playedBefore) return SLOT_COUNT;
  return merges.filter((n) => save.friendMerges >= n).length;
}

const snapshot = (save: SaveData): RequestSnapshot => ({ found: save.found, best: save.best, champions: save.champions, board: save.board, fightLevel: save.fightLevel });

export interface FriendsUpdate {
  save: SaveData;
  /** Slots whose friend has just arrived. */
  fresh: number[];
}

/**
 * Count an action for the friends who were already asking, then bring in new friends and replace wishes that can no
 * longer come true. `save` must already hold what the action did. The same save comes back when nothing changed.
 */
export function updateFriends(save: SaveData, rng: () => number, rules: FightRules, action: Action = {}): FriendsUpdate {
  const moved = advanceRequests(save.requests, action);
  const merges = Math.min(MAX_FRIEND_MERGES, save.friendMerges + countMerges(action.events ?? []));
  const counted = moved === save.requests && merges === save.friendMerges ? save : { ...save, requests: moved, friendMerges: merges };
  const filled = fillSlots(counted.requests, friendsAwake(counted, rules.requests.merges), snapshot(counted), rules, rng);
  return { save: filled.slots === counted.requests ? counted : { ...counted, requests: filled.slots }, fresh: filled.fresh };
}

/** What a finished wish pays him; with Baby Volcadon there are extra lucky eggs. */
export function friendReward(save: SaveData, slot: number, rules: FightRules): Reward {
  const reward = requestReward(slot, save.fightLevel, rules);
  return save.buddies.includes('thumpadon_dino') ? { ...reward, luckyEggs: reward.luckyEggs + rules.buddyWishEggs } : reward;
}

function replace(save: SaveData, slot: number, rng: () => number, rules: FightRules): RequestSlots {
  const out: RequestSlots = [...save.requests];
  out[slot] = makeRequest(slot, snapshot(save), rules, rng, avoidFor(save.requests), save.requests);
  return out;
}

/** A different wish for an unfinished request. Null when there is nothing to swap. */
export function swapFriend(save: SaveData, slot: number, rng: () => number, rules: FightRules): SaveData | null {
  const r = save.requests[slot];
  if (!r || isDone(r)) return null;
  return { ...save, requests: replace(save, slot, rng, rules) };
}

/**
 * Collect a finished request: the reward, one more done and the next wish, all in one save, so it can never be paid
 * twice or lost. Null when there is nothing to collect.
 */
export function collectFriend(save: SaveData, slot: number, rng: () => number, rules: FightRules): { save: SaveData; reward: Reward } | null {
  const r = save.requests[slot];
  if (!r || !isDone(r)) return null;
  const reward = friendReward(save, slot, rules);
  const paid = { ...save, coins: save.coins + reward.coins, luckyEggs: save.luckyEggs + reward.luckyEggs, requestsDone: save.requestsDone + 1 };
  return { save: { ...paid, requests: replace(paid, slot, rng, rules) }, reward };
}

/** For the grown-up tools and tests: every request there is becomes finished. */
export function finishRequests(requests: RequestSlots): RequestSlots {
  return requests.map((r) => r && { ...r, progress: r.count }) as RequestSlots;
}
