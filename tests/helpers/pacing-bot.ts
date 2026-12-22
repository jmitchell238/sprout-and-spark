/**
 * Pacing bot: plays the sim like a 5-year-old (tap anything that glows, press the egg when nothing glows, now and
 * then tap the sword) and records how long each "something new" takes. Pure sim calls only; deterministic per seed.
 * Model choices (fight cadence, time costs) are starters - James to approve.
 */
import {
  canTap,
  createBoard,
  creaturesMade,
  emptyCount,
  giftLuckyEgg,
  gridForFightLevel,
  isStuck,
  rescueBoard,
  resizeBoard,
  spawnEggs,
  tapMerge,
  updateBest,
  type Board,
  type BoardEvent,
  type BoardResult,
  type BestLevels,
} from '../../src/sim/board';
import { simulateFight } from '../../src/sim/fight';
import { mulberry32 } from '../../src/sim/rng';
import { loadGameData } from '../../src/data/load';
import { afterLosses, rulesFromData, type FightRules } from '../../src/sim/rules';

/** Seconds a child needs per tap (starter - James to approve). */
export const SECONDS_PER_TAP = 1.0;
/** Seconds a fight takes to watch, on top of the sword tap itself (starter). */
export const SECONDS_PER_FIGHT = 10;
/** Seconds the first-time creature reveal takes (starter). */
export const SECONDS_PER_REVEAL = 1.5;
/** The bot taps the sword after this many taps... */
export const FIGHT_EVERY_TAPS = 25;
/** ...but only when this share of the board is filled. */
export const FIGHT_MIN_FILL = 0.75;

export const FIGHT_MILESTONES = [2, 5, 10, 15, 20, 30];

export interface BotRun {
  seed: number;
  taps: number;
  fights: number;
  reveals: number;
  seconds: number;
  fightLevel: number;
  /** element -> level -> seconds when that level was first reached (level 1 counts as reached at 0 s). */
  elementLevelAt: Record<string, Record<number, number>>;
  elementLevelTaps: Record<string, Record<number, number>>;
  /** hybrid kind -> seconds when it was first made (any level). */
  hybridAt: Record<string, number>;
  /** fight level -> seconds when the player first stood on that fight level. */
  fightLevelAt: Record<number, number>;
  /** Longest stretch with no new creature and no fight win, in seconds. */
  longestGap: number;
  /** Did the run stop at the tap cap (true) or because everything was found (false)? */
  capped: boolean;
}

export interface BotOptions {
  maxTaps?: number;
}

export function createPacingContext() {
  const data = loadGameData();
  const rules: FightRules = rulesFromData(data);
  return { data, rules, elements: data.elements.elements.map((e) => e.id), hybrids: [...new Set(rules.mixes.map((m) => m.result))] };
}

export function runBot(seed: number, ctx = createPacingContext(), opts: BotOptions = {}): BotRun {
  const { data, rules, elements, hybrids } = ctx;
  const maxTaps = opts.maxTaps ?? 20000;
  const rng = mulberry32(seed);

  let fightLevel = 1;
  let grid = gridForFightLevel(data.board.start, data.board.growth, fightLevel);
  let board: Board = createBoard(grid.cols, grid.rows);
  let best: BestLevels = {};
  let pendingLucky = 0;
  let losses = 0;
  let taps = 0;
  let fights = 0;
  let reveals = 0;
  let sinceFightCheck = 0;
  let lastNewAt = 0;
  let longestGap = 0;
  const seen = new Set<string>();

  const now = () => taps * SECONDS_PER_TAP + fights * SECONDS_PER_FIGHT + reveals * SECONDS_PER_REVEAL;
  const run: BotRun = {
    seed,
    taps: 0,
    fights: 0,
    reveals: 0,
    seconds: 0,
    fightLevel: 1,
    elementLevelAt: {},
    elementLevelTaps: {},
    hybridAt: {},
    fightLevelAt: { 1: 0 },
    longestGap: 0,
    capped: false,
  };
  for (const e of elements) {
    run.elementLevelAt[e] = { 1: 0 };
    run.elementLevelTaps[e] = { 1: 0 };
  }

  const markNew = () => {
    const t = now();
    longestGap = Math.max(longestGap, t - lastNewAt);
    lastNewAt = t;
  };

  /** Record everything the events made: first-time creatures, element levels, hybrids. */
  const absorb = (events: BoardEvent[]) => {
    const made = creaturesMade(events);
    let anyNew = false;
    for (const c of made) {
      const key = `${c.kind}:${c.level}`;
      if (!seen.has(key)) {
        seen.add(key);
        reveals++;
        anyNew = true;
      }
    }
    best = updateBest(best, events, rules);
    const t = now();
    for (const e of elements) {
      for (let l = 1; l <= (best[e] ?? 1); l++) {
        if (run.elementLevelAt[e]![l] === undefined) {
          run.elementLevelAt[e]![l] = t;
          run.elementLevelTaps[e]![l] = taps;
        }
      }
    }
    for (const c of made) if (hybrids.includes(c.kind) && run.hybridAt[c.kind] === undefined) run.hybridAt[c.kind] = t;
    if (anyNew) markNew();
  };

  const apply = (r: BoardResult) => {
    board = r.board;
    absorb(r.events);
  };

  const pressEgg = () => {
    // One egg tap hatches ONE creature (James, 2026-12-20); a saved lucky egg is used only when something hatches.
    const force = pendingLucky > 0 && emptyCount(board) > 0 ? 1 : 0;
    const r = spawnEggs(board, rng, best, rules, force);
    pendingLucky -= force;
    apply(r);
  };

  const allDone = () =>
    elements.every((e) => (best[e] ?? 1) >= rules.maxLevel) &&
    hybrids.every((h) => run.hybridAt[h] !== undefined) &&
    fightLevel > FIGHT_MILESTONES[FIGHT_MILESTONES.length - 1]!;

  while (taps < maxTaps && !allDone()) {
    // One action = one tap.
    taps++;
    sinceFightCheck++;
    const full = board.cells.length - emptyCount(board);
    if (sinceFightCheck >= FIGHT_EVERY_TAPS && full >= FIGHT_MIN_FILL * board.cells.length) {
      sinceFightCheck = 0;
      fights++;
      const res = simulateFight(board, fightLevel, rng, afterLosses(rules, losses));
      if (res.result === 'win') {
        fightLevel++;
        losses = 0;
        const g = gridForFightLevel(data.board.start, data.board.growth, fightLevel);
        board = resizeBoard(board, g.cols, g.rows);
        if (run.fightLevelAt[fightLevel] === undefined) run.fightLevelAt[fightLevel] = now();
        markNew();
      } else {
        losses++;
        const r = giftLuckyEgg(board, rng, best, rules);
        if (r.events.length === 0) pendingLucky++;
        apply(r);
      }
      continue;
    }
    let tapIndex = -1;
    for (let i = 0; i < board.cells.length; i++) {
      if (board.cells[i] && canTap(board, i, rules)) {
        tapIndex = i;
        break;
      }
    }
    if (tapIndex >= 0) {
      apply(tapMerge(board, tapIndex, rules)); // two level 10s make a champion that stays on the board
    } else if (emptyCount(board) > 0) {
      pressEgg();
    } else if (isStuck(board, rules)) {
      apply(rescueBoard(board, rules));
      pressEgg();
    } else {
      pressEgg();
    }
  }

  run.capped = !allDone();
  if (run.capped) longestGap = Math.max(longestGap, now() - lastNewAt);
  run.taps = taps;
  run.fights = fights;
  run.reveals = reveals;
  run.seconds = now();
  run.fightLevel = fightLevel;
  run.longestGap = longestGap;
  return run;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
