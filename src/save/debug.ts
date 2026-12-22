import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { bookPages } from '../render/book';
import { createBoard, gridForFightLevel, resizeBoard } from '../sim/board';
import { nextGiantBossLevel } from '../sim/fight';
import { mulberry32 } from '../sim/rng';
import { rulesFromData } from '../sim/rules';
import { finishRequests, MAX_FRIEND_MERGES, updateFriends } from './friends';
import { defaultSave, migrateSave, type SaveData } from './types';

/**
 * The grown-up's test tools, as pure functions on a save. Each returns a new save that has been through `migrateSave`
 * (so it is always valid and clamped); none touches storage. The debug scene hands the result to the save store.
 */

function clean(save: SaveData): SaveData {
  return migrateSave(save) ?? defaultSave();
}

export function addCoins(save: SaveData, n: number): SaveData {
  return clean({ ...save, coins: save.coins + n });
}

export function addLuckyEggs(save: SaveData, n: number): SaveData {
  return clean({ ...save, luckyEggs: save.luckyEggs + n });
}

/** Make today's daily gift claimable again. */
export function giftAgain(save: SaveData): SaveData {
  return clean({ ...save, lastGift: '' });
}

/** Set the fight level (at least 1). */
export function setFightLevel(save: SaveData, level: number): SaveData {
  return clean({ ...save, fightLevel: Math.max(1, Math.floor(level)), losses: 0 });
}

/**
 * Put the player in a world: pieces that cannot exist there are cleared off the board (the collection, best levels and
 * coins stay) and the board is as big as the fight level says.
 */
export function setWorld(save: SaveData, data: GameData, world: number): SaveData {
  const view = worldView(data, world);
  const can = new Set([...view.elements.elements, ...view.creatures.hybrids, ...view.secret.forms, view.secret.finale].map((k) => k.id));
  let board = save.board;
  if (board) {
    const grid = gridForFightLevel(view.board.start, view.board.growth, save.fightLevel);
    board = resizeBoard({ ...board, cells: board.cells.map((c) => (c && can.has(c.kind) ? c : null)) }, grid.cols, grid.rows);
  }
  return clean({ ...save, world: view.world, worldsSeen: Math.max(save.worldsSeen, view.world), board });
}

/** Every "kind:level" key the book shows: elements at levels 1..max, and each hybrid at the first level of each growth stage. */
export function bookKeys(data: GameData): string[] {
  const keys: string[] = [];
  for (const page of bookPages(data)) for (const slot of page.slots) keys.push(`${slot.kind}:${slot.level}`);
  return keys;
}

/** Mark the whole book found and set every element's best level to the top. Coins, board and the rest stay. */
export function unlockBook(save: SaveData, data: GameData): SaveData {
  const found = [...new Set([...save.found, ...bookKeys(data)])];
  const best = { ...save.best };
  for (const e of data.elements.elements) best[e.id] = data.elements.maxLevel;
  return clean({ ...save, found, best });
}

/** Fill the whole board (as big as this fight level gives) with one creature, and count it as found and reached. */
export function fillBoard(save: SaveData, data: GameData, kind: string, level: number): SaveData {
  const lv = Math.max(1, Math.min(data.elements.maxLevel, Math.floor(level)));
  const grid = gridForFightLevel(data.board.start, data.board.growth, save.fightLevel);
  const base = save.board ? resizeBoard(save.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
  const board = { ...base, cells: base.cells.map(() => ({ kind, level: lv })) };
  const key = `${kind}:${lv}`;
  const found = save.found.includes(key) ? save.found : [...save.found, key];
  const isElement = data.elements.elements.some((e) => e.id === kind);
  const best = isElement ? { ...save.best, [kind]: Math.max(save.best[kind] ?? 1, lv) } : save.best;
  return clean({ ...save, board, found, best });
}

/**
 * For testing the secret: the two champions that make the unlock form, in the first two cells of the board (the other
 * cells stay). Makes a board of this fight level's size when there is none.
 */
export function placeSecretPair(save: SaveData, data: GameData): SaveData {
  const form = testForm(data);
  const grid = gridForFightLevel(data.board.start, data.board.growth, save.fightLevel);
  const base = save.board ?? createBoard(grid.cols, grid.rows);
  const cells = [...base.cells];
  for (const [i, kind] of [form.a, form.b].entries()) cells[i] = { kind, level: data.elements.maxLevel, champion: true };
  // Where the unlock giant cannot be made, it counts as found so the pair works.
  const found = form.id === data.secret.unlock ? save.found : withKey(save.found, `${data.secret.unlock}:${data.secret.level}`);
  return clean({ ...save, board: { ...base, cells }, found });
}

/** The unlock giant, or this world's first when the unlock cannot be made here. */
function testForm(data: GameData): GameData['secret']['forms'][number] {
  return data.secret.forms.find((f) => f.id === data.secret.unlock) ?? data.secret.forms[0]!;
}

function withKey(found: string[], key: string): string[] {
  return found.includes(key) ? found : [...found, key];
}

/**
 * For testing Mega levels: the unlock form and three champions to feed it, in the first four cells of the board (the
 * other cells stay), and the form counted as found. Makes a board of this fight level's size when there is none.
 */
export function placeMegaTest(save: SaveData, data: GameData): SaveData {
  const form = testForm(data);
  const grid = gridForFightLevel(data.board.start, data.board.growth, save.fightLevel);
  const base = save.board ?? createBoard(grid.cols, grid.rows);
  const cells = [...base.cells];
  cells[0] = { kind: form.id, level: data.secret.level };
  for (const [i, kind] of [form.a, form.b, 'water'].entries()) cells[i + 1] = { kind, level: data.elements.maxLevel, champion: true };
  const found = withKey(withKey(save.found, `${data.secret.unlock}:${data.secret.level}`), `${form.id}:${data.secret.level}`);
  return clean({ ...save, board: { ...base, cells }, found });
}

/**
 * For testing giant bosses: the fight level goes to the next giant boss level (50, then 75, ...), and the unlock form is
 * counted as found, without which there are no giant bosses.
 */
export function giantBossTest(save: SaveData, data: GameData): SaveData {
  const rules = rulesFromData(data);
  const key = `${data.secret.unlock}:${data.secret.level}`;
  const found = save.found.includes(key) ? save.found : [...save.found, key];
  return clean({ ...save, fightLevel: nextGiantBossLevel(save.fightLevel, rules), found });
}

/** All three friends are here and every one of their requests is finished, ready to collect. */
export function finishAllRequests(save: SaveData, data: GameData): SaveData {
  const here = updateFriends({ ...save, friendMerges: MAX_FRIEND_MERGES }, mulberry32(1), rulesFromData(data)).save;
  return clean({ ...here, requests: finishRequests(here.requests) });
}

/** The rainbow egg stands by the board (James's own test of the Big Hatch). */
export function rainbowEggTest(save: SaveData, data: GameData): SaveData {
  const { unlock, level } = data.secret;
  const key = `${unlock}:${level}`;
  return setFightLevel(clean({ ...save, found: save.found.includes(key) ? save.found : [...save.found, key] }), Math.max(save.fightLevel, data.hatch.eggAbove + 1));
}

/** A brand new save (the player keeps their face and slot). */
export function resetSave(): SaveData {
  return defaultSave();
}
