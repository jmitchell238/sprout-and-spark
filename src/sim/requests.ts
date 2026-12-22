/**
 * "Friends ask": three requests at a time, one easy, one medium and one big. Pure: no Phaser, no DOM, no clock, no
 * Math.random (randomness comes in as `rng`). Numbers come from data/requests.json.
 *
 * Only what is done after a request appeared counts: progress comes from the events of an action (merge, mix, hatch,
 * purchase, champion, feed) and from won fights, never from what is already on the board.
 */
import { eggLevel, isSecret, megaOf, type BestLevels, type Board, type BoardEvent, type Rules } from './board';
import { enemyTeamFor, giantsUnlocked } from './fight';
import { fightCoins, type FightRules } from './rules';

export type RequestType = 'make' | 'find' | 'champion' | 'win' | 'boss' | 'feed';
export const REQUEST_TYPES: readonly RequestType[] = ['make', 'find', 'champion', 'win', 'boss', 'feed'];

export interface Request {
  type: RequestType;
  /** The creature (make, find, champion) or giant (feed) asked for; '' for fights. */
  kind: string;
  /** make/find: the creature's level. boss: the boss's fight level. feed: the Mega level to reach. champion: the top level. win: 0. */
  level: number;
  /** How many times it must be done. */
  count: number;
  progress: number;
  /** The little creature who asks, as "kind:level" (kept, so he is the same after a reload). */
  face: string;
}

/** Slot 0 is the easy request, 1 the medium one, 2 the big one. A slot with no friend yet is null. */
export type RequestSlots = [Request | null, Request | null, Request | null];
export const SLOT_COUNT = 3;

export interface TierReward {
  /** Coins, counted in wins at his fight level. */
  winCoins: number;
  luckyEggs: number;
}

/** data/requests.json. */
export interface RequestRules {
  /** Merges a new player has made when the first, second and third friend arrive. */
  merges: number[];
  easy: TierReward & { levelsAboveEgg: number; wins: number };
  medium: TierReward & { levelsAboveBest: number; wins: number };
  /** `championFrom`: champions are asked for kinds already this high. `topWithin`: level 10 of a kind this near the best one. */
  big: TierReward & { championFrom: number; topWithin: number };
}

/** What a request is made from. */
export interface RequestSnapshot {
  found: Iterable<string>;
  best: BestLevels;
  champions: readonly string[];
  board: Board | null;
  fightLevel: number;
}

/** The book's growth stages of a mix (a test keeps them equal to MIX_STAGE_RANGES). */
export const STAGE_RANGES: ReadonlyArray<[number, number]> = [
  [1, 3],
  [4, 6],
  [7, 9],
  [10, 10],
];

/** Two requests with the same key are the same wish. */
export function wishKey(r: Request): string {
  if (r.type === 'win' || r.type === 'boss') return r.type;
  if (r.type === 'champion') return `champion:${r.kind}`;
  if (r.type === 'feed') return `feed:${r.kind}`;
  return `creature:${r.kind}:${r.level}`;
}

export function isDone(r: Request): boolean {
  return r.progress >= r.count;
}

/** The first boss fight from `fightLevel` on. */
export function nextBossLevel(fightLevel: number, rules: FightRules, giants: boolean): number {
  for (let level = Math.max(1, fightLevel); level < fightLevel + 1000; level++) if (enemyTeamFor(level, rules, giants).boss) return level;
  return fightLevel;
}

const request = (type: RequestType, kind: string, level: number, count = 1): Request => ({ type, kind, level, count, progress: 0, face: '' });

const isElement = (kind: string, rules: Rules): boolean => rules.egg.elements.some((e) => e.id === kind);
const mixOf = (kind: string, rules: Rules): { a: string; b: string } | undefined => rules.mixes.find((m) => m.result === kind);

/** The lowest level of this kind that eggs still lead to: an element's egg level; a mix is one above its two elements'. */
function eggFloor(kind: string, s: RequestSnapshot, rules: Rules): number {
  const mix = mixOf(kind, rules);
  if (!mix) return eggLevel(kind, s.best, rules, false);
  return 1 + Math.max(eggLevel(mix.a, s.best, rules, false), eggLevel(mix.b, s.best, rules, false));
}

/** True when the creatures already on the board are worth a level `level` of this kind (two of one level make the next). */
function boardBuilds(kind: string, level: number, board: Board | null): boolean {
  let worth = 0;
  for (const p of board?.cells ?? []) if (p && p.kind === kind && !p.champion && p.level < level) worth += 2 ** (p.level - level);
  return worth >= 1;
}

/** Can this creature still be newly made: from eggs, or from what is on the board? (A shop visit is not asked of a child.) */
function canMake(kind: string, level: number, s: RequestSnapshot, rules: Rules): boolean {
  if (level < 1 || level > rules.maxLevel) return false;
  if (!isElement(kind, rules) && !mixOf(kind, rules)) return false;
  if (!isElement(kind, rules) && level < 2) return false;
  return level >= eggFloor(kind, s, rules) || boardBuilds(kind, level, s.board);
}

/** True while the player can still finish this request. A finished one is always kept. */
export function isPossible(r: Request, s: RequestSnapshot, rules: FightRules): boolean {
  if (isDone(r)) return true;
  if (r.type === 'win') return true;
  const unlocked = giantsUnlocked(s.found, rules);
  if (r.type === 'boss') return r.level >= s.fightLevel && enemyTeamFor(r.level, rules, unlocked).boss;
  if (r.type === 'champion') return isElement(r.kind, rules) || mixOf(r.kind, rules) !== undefined;
  if (r.type === 'feed') {
    const max = rules.secret?.mega.max ?? 0;
    return unlocked && r.level <= max && (s.board?.cells.some((c) => c !== null && c.kind === r.kind && isSecret(c.kind, rules) && megaOf(c) < max) ?? false);
  }
  if (r.type === 'find') {
    const found = new Set(s.found);
    const range = isElement(r.kind, rules) ? undefined : STAGE_RANGES.find(([lo, hi]) => r.level >= lo && r.level <= hi);
    const [lo, hi] = range ?? [r.level, r.level];
    for (let level = lo; level <= hi; level++) if (found.has(`${r.kind}:${level}`)) return false;
  }
  return canMake(r.kind, r.level, s, rules);
}

// ---------------------------------------------------------------- what can be asked

const elementsOf = (rules: Rules): string[] => rules.egg.elements.filter((e) => e.weight > 0).map((e) => e.id);
const bestOf = (s: RequestSnapshot, element: string): number => s.best[element] ?? 1;

/** The highest level of a kind ever made. */
function highest(kind: string, found: Set<string>, rules: Rules): number {
  for (let level = rules.maxLevel; level > 0; level--) if (found.has(`${kind}:${level}`)) return level;
  return 0;
}

/** Book places still empty that are a step or so away. */
function findable(s: RequestSnapshot, found: Set<string>, rules: Rules): Request[] {
  const out: Request[] = [];
  for (const element of elementsOf(rules)) {
    const top = Math.min(rules.maxLevel, bestOf(s, element) + 1);
    for (let level = eggFloor(element, s, rules); level <= top; level++) {
      if (found.has(`${element}:${level}`)) continue;
      out.push(request('find', element, level));
      break;
    }
  }
  for (const mix of rules.mixes) {
    const reach = Math.min(rules.maxLevel, Math.min(bestOf(s, mix.a), bestOf(s, mix.b)) + 1);
    const floor = eggFloor(mix.result, s, rules);
    for (const [lo, hi] of STAGE_RANGES) {
      let seen = false;
      for (let level = lo; level <= hi; level++) seen ||= found.has(`${mix.result}:${level}`);
      const level = Math.max(2, lo, floor);
      if (seen || level > hi || level > reach) continue;
      out.push(request('find', mix.result, level));
      break;
    }
  }
  return out;
}

/** The wishes a slot could ask, grouped by sort: the sort is picked first, so one with many creatures does not crowd out the rest. */
function candidates(slot: number, s: RequestSnapshot, rules: FightRules): Request[][] {
  const max = rules.maxLevel;
  const numbers = rules.requests;
  const found = new Set(s.found);
  const elements = elementsOf(rules);
  const make = (kind: string, level: number): Request[] => (canMake(kind, level, s, rules) ? [request('make', kind, level)] : []);
  if (slot === 0) {
    const eggs = elements.flatMap((e) => {
      const egg = eggFloor(e, s, rules);
      return Array.from({ length: numbers.easy.levelsAboveEgg + 1 }, (_, i) => make(e, egg + i)).flat();
    });
    return [eggs, [request('win', '', 0, numbers.easy.wins)]];
  }
  if (slot === 1) {
    const creatures = elements.flatMap((e) => {
      const levels = new Set(Array.from({ length: numbers.medium.levelsAboveBest + 1 }, (_, i) => Math.max(2, Math.min(max, bestOf(s, e) + i))));
      return [...levels].flatMap((level) => make(e, level));
    });
    const mixes = rules.mixes.flatMap((m) => make(m.result, Math.max(2, Math.min(max, bestOf(s, m.a), bestOf(s, m.b)))));
    return [creatures, mixes, [request('win', '', 0, numbers.medium.wins)], findable(s, found, rules)];
  }
  const unlocked = giantsUnlocked(found, rules);
  const near = [...elements.filter((e) => bestOf(s, e) >= numbers.big.championFrom), ...rules.mixes.map((m) => m.result).filter((k) => highest(k, found, rules) >= numbers.big.championFrom)];
  const fresh = near.filter((k) => !s.champions.includes(k));
  const champions = (fresh.length > 0 ? fresh : near).map((k) => request('champion', k, max));
  const strongest = Math.max(...elements.map((e) => bestOf(s, e)));
  const tops = [
    ...elements.filter((e) => bestOf(s, e) >= strongest - numbers.big.topWithin),
    ...rules.mixes.map((m) => m.result).filter((k) => highest(k, found, rules) >= numbers.big.championFrom),
  ].flatMap((k) => make(k, max));
  const boss = [request('boss', '', nextBossLevel(s.fightLevel, rules, unlocked))];
  const hungry = new Map<string, Request>();
  if (unlocked && rules.secret) {
    for (const c of s.board?.cells ?? []) {
      if (c && isSecret(c.kind, rules) && megaOf(c) < rules.secret.mega.max && !hungry.has(c.kind)) hungry.set(c.kind, request('feed', c.kind, megaOf(c) + 1));
    }
  }
  return [champions, boss, tops, [...hungry.values()]];
}

function pick<T>(list: T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
}

/**
 * Who asks: one of the small creatures he has found (never a giant), preferring one whose kind no other friend is and
 * that is not the thing being asked for.
 */
function faceFor(s: RequestSnapshot, rules: Rules, rng: () => number, taken: ReadonlySet<string>): string {
  const small = [...new Set(s.found)].filter((key) => {
    const [kind = '', level = ''] = key.split(':');
    return (isElement(kind, rules) || mixOf(kind, rules) !== undefined) && Number(level) >= 1 && Number(level) <= rules.maxLevel;
  });
  const first = `${rules.egg.elements[0]!.id}:1`;
  const unused = small.filter((key) => !taken.has(key.split(':')[0]!));
  return small.length === 0 ? first : pick(unused.length > 0 ? unused : small, rng);
}

/**
 * A new request for a slot. `avoid` holds wish keys that must not come up: the other two friends' wishes and the one
 * this friend asked last.
 */
export function makeRequest(slot: number, s: RequestSnapshot, rules: FightRules, rng: () => number, avoid: ReadonlySet<string>, others: readonly (Request | null)[] = []): Request {
  const all = candidates(slot, s, rules);
  const open = all.map((group) => group.filter((r) => !avoid.has(wishKey(r)))).filter((group) => group.length > 0);
  // With the game's data there is always something else to ask; a fight is the fallback that is never impossible.
  const wish = open.length === 0 ? request('win', '', 0, 1) : pick(pick(open, rng), rng);
  const taken = new Set(others.map((r) => r?.face.split(':')[0] ?? ''));
  taken.add(wish.kind);
  return { ...wish, face: faceFor(s, rules, rng, taken) };
}

/** The wish keys a new request for `slot` must avoid. */
export function avoidFor(slots: RequestSlots): Set<string> {
  const out = new Set<string>();
  // Its own old wish (slots[slot]) is in too, so a friend never asks the same thing twice running.
  for (const r of slots) if (r) out.add(wishKey(r));
  return out;
}

export interface FilledSlots {
  slots: RequestSlots;
  /** Slots that got a friend who was not there before. */
  fresh: number[];
}

/**
 * Give every awake slot (`awake` friends, from the first) a request, and replace any that can no longer be finished.
 * The same slots come back untouched when there is nothing to do.
 */
export function fillSlots(slots: RequestSlots, awake: number, s: RequestSnapshot, rules: FightRules, rng: () => number): FilledSlots {
  const out: RequestSlots = [...slots];
  const fresh: number[] = [];
  let changed = false;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const old = out[i]!;
    if (old && isPossible(old, s, rules)) continue;
    if (!old && i >= awake) continue;
    out[i] = makeRequest(i, s, rules, rng, avoidFor(out), out);
    if (!old) fresh.push(i);
    changed = true;
  }
  return { slots: changed ? out : slots, fresh };
}

// ---------------------------------------------------------------- progress

export interface Action {
  events?: readonly BoardEvent[];
  /** A won fight. */
  win?: { fightLevel: number; boss: boolean };
}

/** True when this event newly made the creature asked for, or did what was asked with it. */
function eventAnswers(r: Request, ev: BoardEvent): boolean {
  if (r.type === 'champion') return ev.type === 'champion' && ev.kind === r.kind;
  if (r.type === 'feed') return ev.type === 'mega' && ev.kind === r.kind && ev.mega >= r.level;
  if (r.type !== 'make' && r.type !== 'find') return false;
  return (ev.type === 'hatch' || ev.type === 'merge' || ev.type === 'mix') && ev.kind === r.kind && ev.level === r.level;
}

/** How far one action takes this request. */
function steps(r: Request, action: Action): number {
  const win = action.win;
  if (win && r.type === 'win') return 1;
  if (win && r.type === 'boss') return win.boss && win.fightLevel >= r.level ? 1 : 0;
  return action.events?.filter((ev) => eventAnswers(r, ev)).length ?? 0;
}

/** The slots after an action (the same object when nothing moved). One action may move several requests. */
export function advanceRequests(slots: RequestSlots, action: Action): RequestSlots {
  let changed = false;
  const out = slots.map((r) => {
    if (!r || isDone(r)) return r;
    const n = steps(r, action);
    if (n === 0) return r;
    changed = true;
    return { ...r, progress: Math.min(r.count, r.progress + n) };
  }) as RequestSlots;
  return changed ? out : slots;
}

/** Merges of any sort in these events: what a new player has done before friends come. */
export function countMerges(events: readonly BoardEvent[]): number {
  return events.filter((e) => e.type === 'merge' || e.type === 'mix' || e.type === 'champion' || e.type === 'secret' || e.type === 'mega').length;
}

export interface Reward {
  coins: number;
  luckyEggs: number;
}

/** What collecting this slot's request pays at this fight level. */
export function requestReward(slot: number, fightLevel: number, rules: FightRules): Reward {
  const tier = [rules.requests.easy, rules.requests.medium, rules.requests.big][slot]!;
  return { coins: tier.winCoins * fightCoins('win', fightLevel, false, rules), luckyEggs: tier.luckyEggs };
}
