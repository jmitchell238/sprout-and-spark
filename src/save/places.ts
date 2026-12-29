/**
 * Going back to a world he has already reached (James, 2026-12-29). Each world keeps its own board, coins, fight level,
 * best levels and friends; what he has collected (found, champions, Mega levels, stars, lucky eggs, babies) goes with him.
 */
import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { createBoard, gridForFightLevel, resizeBoard, type Piece } from '../sim/board';
import type { Place, SaveData } from './types';

/** The part of the save that stays behind in a world. */
export function placeOf(save: SaveData): Place {
  return { board: save.board, best: save.best, coins: save.coins, fightLevel: save.fightLevel, losses: save.losses, requests: save.requests };
}

/** A world he has no place in yet (hatched past it before places were kept): a new start there. */
function newPlace(data: GameData, world: number): Place {
  const { cols, rows } = worldView(data, world).board.start;
  return { board: createBoard(cols, rows), best: {}, coins: 0, fightLevel: 1, losses: 0, requests: [null, null, null] };
}

/**
 * Until 0.0.072 leaving a world threw its board away. No world could be left below fight level 51 then, so a finished
 * world at 50 or lower is one that lost its progress.
 */
const LOST_BELOW = 51;

/**
 * Give a lost world back what he had made there (James, 2026-12-29): one of the highest level of each of its kinds and
 * its giant, the best levels to match, and fight level 51. What is already on the board and his coins stay. The exact
 * old board cannot come back. Any other save is returned as it is.
 */
export function restoreLost(save: SaveData, data: GameData): SaveData {
  if (save.world >= save.worldsSeen || save.fightLevel >= LOST_BELOW) return save;
  const view = worldView(data, save.world);
  const highest = (kind: string): number => Math.max(0, ...save.found.filter((key) => key.startsWith(`${kind}:`)).map((key) => Number(key.split(':')[1])));
  const elements = view.elements.elements.map((e) => e.id);
  const giant = data.worlds[save.world - 1]!.unlockGiant ?? data.secret.unlock;
  const best = { ...save.best };
  for (const id of elements) if (highest(id) > (best[id] ?? 1)) best[id] = highest(id);
  const grid = gridForFightLevel(view.board.start, view.board.growth, LOST_BELOW);
  const board = save.board ? resizeBoard(save.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
  const cells = board.cells.slice();
  const added = new Set<number>();
  for (const kind of [...elements, ...view.mixes.mixes.map((m) => m.result), giant]) {
    const level = highest(kind);
    if (level === 0 || cells.some((c) => c?.kind === kind && c.level >= level)) continue;
    let at = cells.indexOf(null);
    // A full board: the smallest creature that was not just given back makes room.
    if (at < 0) cells.forEach((c, i) => { if (!added.has(i) && (at < 0 || c!.level < cells[at]!.level)) at = i; });
    const piece: Piece = { kind, level };
    const mega = save.mega[kind] ?? 0;
    if (kind === giant && mega > 0) piece.mega = mega;
    cells[at] = piece;
    added.add(at);
  }
  return { ...save, best, fightLevel: LOST_BELOW, board: { ...board, cells } };
}

/** The save after travelling to `world`, or the save as it is when he cannot go there (or is there). */
export function visit(save: SaveData, data: GameData, world: number): SaveData {
  if (world === save.world || !Number.isInteger(world) || world < 1 || world > save.worldsSeen) return save;
  const { [world]: there, ...others } = save.places;
  const place = there ?? newPlace(data, world);
  const view = worldView(data, world);
  const grid = gridForFightLevel(view.board.start, view.board.growth, place.fightLevel);
  const board = place.board ? resizeBoard(place.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
  return restoreLost({ ...save, ...place, board, world, places: { ...others, [save.world]: placeOf(save) } }, data);
}
