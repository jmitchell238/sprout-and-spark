/**
 * Plays one world from an empty board to the point where its rainbow egg would appear (its own giant found and a giant
 * boss at EGG_BOSS or above beaten), the way a child who knows the game does: drags pairs together, makes champions and
 * the giant, feeds him, sells when full, collects from the friends and fights whenever the board is half full.
 * Pure sim calls only; deterministic per seed. Time is nonstop tapping: a real child takes two to three times as long.
 */
import { loadGameData } from '../../src/data/load';
import { collectFriend, updateFriends } from '../../src/save/friends';
import { bossEggs, bringsMatch, fightStomp, hatchesTwo, luckyRules } from '../../src/save/hatch';
import { defaultSave, type SaveData } from '../../src/save/types';
import { createBoard, dragMerge, emptyCount, gridForFightLevel, isSecret, megaOf, resizeBoard, savedLucky, sell, spawnEggs, updateBest, creaturesMade, type BoardResult } from '../../src/sim/board';
import { fightCoins } from '../../src/sim/rules';
import { buy, forSaleKeys, shopItems, type ShopItem } from '../../src/sim/shop';
import { enemyStrength, enemyTeamFor, giantsUnlocked, simulateFight, teamStrength } from '../../src/sim/fight';
import { isDone } from '../../src/sim/requests';
import { mulberry32 } from '../../src/sim/rng';
import { afterLosses, type FightRules } from '../../src/sim/rules';
import { SECONDS_PER_FIGHT, SECONDS_PER_TAP } from './pacing-bot';

export const EGG_BOSS = loadGameData().hatch.eggAbove;
const FIGHT_EVERY = 25;

export interface FullRun {
  /** Minutes when each thing first happened: "champion", "giant", "fight:N", "egg". */
  at: Record<string, number>;
  /** Merges and new creatures in the first minute. */
  firstMinute: { merges: number; found: number };
  /** His strength over the enemy's at each fight he won, by fight level. */
  edge: Record<number, number>;
  /** The strongest his team has been by the end of each minute. */
  strength: number[];
  fights: number;
  lost: number;
  /** Most losses in a row. */
  worstStreak: number;
  requestsDone: number;
  /** Longest stretch without a new creature, a won fight or a finished wish, in minutes. */
  longestGap: number;
}

/** `babies`: the baby giants he brings from the worlds before, with their powers. */
export function playToEgg(seed: number, rules: FightRules, maxTaps = 20000, minutes = 0, babies: string[] = []): FullRun {
  const rng = mulberry32(seed);
  const data = loadGameData();
  rules = luckyRules(rules, { ...defaultSave(), buddies: babies }, data);
  const grid = gridForFightLevel(rules.grid.start, rules.grid.growth, 1);
  let save: SaveData = { ...defaultSave(), buddies: babies, board: createBoard(grid.cols, grid.rows) };
  const run: FullRun = { at: {}, firstMinute: { merges: 0, found: 0 }, edge: {}, strength: [], fights: 0, lost: 0, worstStreak: 0, requestsDone: 0, longestGap: 0 };
  const secret = rules.secret!;
  let taps = 0;
  let sinceFight = 0;
  let losses = 0;
  let last = 0;
  const now = (): number => (taps * SECONDS_PER_TAP + run.fights * SECONDS_PER_FIGHT) / 60;
  const mark = (key: string): void => void (run.at[key] ??= now());
  const fresh = (): void => {
    run.longestGap = Math.max(run.longestGap, now() - last);
    last = now();
  };

  const apply = (r: BoardResult): boolean => {
    if (r.events.length === 0) return false;
    const found = new Set(save.found);
    for (const c of creaturesMade(r.events)) found.add(`${c.kind}:${c.level}`);
    if (found.size > save.found.length) fresh();
    if (now() <= 1) {
      run.firstMinute.merges += r.events.filter((e) => e.type === 'merge' || e.type === 'mix').length;
      run.firstMinute.found = found.size;
    }
    const champions = r.events.flatMap((e) => (e.type === 'champion' ? [e.kind] : []));
    if (champions.length > 0) mark('champion');
    save = { ...save, board: r.board, best: updateBest(save.best, r.events, rules), found: [...found], champions: [...new Set([...save.champions, ...champions])] };
    if (giantsUnlocked(found, rules)) mark('giant');
    save = updateFriends(save, rng, rules, { events: r.events }).save;
    return true;
  };
  const drag = (i: number, j: number): boolean => i >= 0 && j >= 0 && i !== j && apply(dragMerge(save.board!, i, j, rules, giantsUnlocked(save.found, rules)));

  /** One tap or drag. */
  const act = (): void => {
    const done = save.requests.findIndex((r) => r !== null && isDone(r));
    if (done >= 0) {
      save = collectFriend(save, done, rng, rules)!.save;
      fresh();
      return;
    }
    const cells = save.board!.cells;
    const champion = (kind: string): number => cells.findIndex((c) => c?.champion === true && c.kind === kind);
    const giantAt = cells.findIndex((c) => c !== null && isSecret(c.kind, rules));
    const unlock = secret.forms.find((f) => f.id === secret.unlock)!;
    if (giantAt < 0 && drag(champion(unlock.a), champion(unlock.b))) return;
    // Champions are saved for the giant until he is there, then they are his food.
    if (giantAt >= 0 && megaOf(cells[giantAt]!) < secret.mega.max && drag(cells.findIndex((c) => c?.champion === true), giantAt)) return;
    for (let i = 0; i < cells.length; i++) {
      const a = cells[i];
      if (!a || a.champion || isSecret(a.kind, rules)) continue;
      for (let j = i + 1; j < cells.length; j++) {
        const b = cells[j];
        if (b && !b.champion && b.kind === a.kind && b.level === a.level && drag(i, j)) return;
      }
    }
    const room = emptyCount(save.board!);
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const [a, b] = [cells[i], cells[j]];
        if (!a || !b || a.champion || b.champion || a.kind === b.kind || a.level !== b.level) continue;
        // Mix when it is getting full, and now and then on the way to the giant's second champion.
        const wanted = giantAt < 0 && a.level === rules.maxLevel - 1 && champion(unlock.b) < 0 && [a.kind, b.kind].every((k) => rules.mixes.some((m) => m.result === unlock.b && (m.a === k || m.b === k)));
        if ((room <= 1 || (wanted && rng() < 0.5)) && drag(i, j)) return;
      }
    }
    if (room > 0) {
      // He shops too: the dearest creature he can pay for that completes a pair.
      const single = (k: string, l: number): boolean => cells.filter((c) => c && !c.champion && c.kind === k && c.level === l).length % 2 === 1;
      const item = shopItems(forSaleKeys(save.found, save.best, rules), save.best, rules)
        .filter((i): i is Extract<ShopItem, { type: 'creature' }> => i.type === 'creature' && i.price <= save.coins && single(i.kind, i.level))
        .pop();
      if (item) {
        const bought = buy(save.board!, save.coins, item, rng, save.best, rules);
        save = { ...save, coins: bought.coins };
        apply(bought);
        return;
      }
      const lucky = savedLucky(save.luckyEggs, save.best, rules) > 0 ? 1 : 0;
      save = { ...save, luckyEggs: save.luckyEggs - lucky };
      apply(spawnEggs(save.board!, rng, save.best, rules, lucky, bringsMatch(save)));
      if (hatchesTwo(save)) apply(spawnEggs(save.board!, rng, save.best, rules, 0, bringsMatch(save)));
      return;
    }
    const spare = cells.map((c, i) => ({ c: c!, i })).filter((q) => !q.c.champion && !isSecret(q.c.kind, rules)).sort((p, q) => p.c.level - q.c.level)[0];
    // Too many champions leave no room to grow: those the giant does not need go first.
    const crowns = cells.map((c, i) => ({ c: c!, i })).filter((q) => q.c.champion);
    const needless = crowns.find((q) => (q.c.kind !== unlock.a && q.c.kind !== unlock.b) || champion(q.c.kind) !== q.i);
    if (needless && crowns.length > cells.length / 2) {
      apply(sell(save.board!, needless.i, rules));
      return;
    }
    const extra = spare ?? cells.map((c, i) => ({ c: c!, i })).find((q) => q.c.champion && q.c.kind !== unlock.a && q.c.kind !== unlock.b) ?? { i: 0 };
    apply(sell(save.board!, extra.i, rules));
  };

  // To the egg, or for `minutes` when given.
  while ((minutes > 0 ? now() < minutes : run.at.egg === undefined) && taps < maxTaps) {
    const minute = Math.floor(now());
    run.strength[minute] = Math.max(run.strength[minute] ?? run.strength[minute - 1] ?? 0, teamStrength(save.board!, rules));
    taps++;
    sinceFight++;
    if (sinceFight < FIGHT_EVERY || emptyCount(save.board!) > save.board!.cells.length / 2) {
      act();
      continue;
    }
    sinceFight = 0;
    run.fights++;
    const level = save.fightLevel;
    const giants = giantsUnlocked(save.found, rules);
    const fair = afterLosses(rules, losses);
    if (simulateFight(save.board!, level, rng, fair, giants, fightStomp(save, data)).result !== 'win') {
      run.lost++;
      losses++;
      run.worstStreak = Math.max(run.worstStreak, losses);
      save = { ...save, luckyEggs: save.luckyEggs + 1 };
      continue;
    }
    losses = 0;
    run.edge[level] = teamStrength(save.board!, rules) / enemyStrength(level, fair, giants);
    const team = enemyTeamFor(level, rules, giants);
    if (team.giant && level >= EGG_BOSS) mark('egg');
    const next = gridForFightLevel(rules.grid.start, rules.grid.growth, level + 1);
    save = { ...save, coins: save.coins + fightCoins('win', level, team.boss, rules, !!team.giant), fightLevel: level + 1, luckyEggs: save.luckyEggs + bossEggs(save, team.boss), board: resizeBoard(save.board!, next.cols, next.rows) };
    save = updateFriends(save, rng, rules, { win: { fightLevel: level, boss: team.boss } }).save;
    mark(`fight:${level + 1}`);
    fresh();
  }
  run.requestsDone = save.requestsDone;
  run.longestGap = Math.max(run.longestGap, now() - last);
  return run;
}
