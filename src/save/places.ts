/**
 * Going back to a world he has already reached (James, 2026-12-29). Each world keeps its own board, coins, fight level,
 * best levels and friends; what he has collected (found, champions, Mega levels, stars, lucky eggs, babies) goes with him.
 */
import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { createBoard, gridForFightLevel, resizeBoard } from '../sim/board';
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

/** The save after travelling to `world`, or the save as it is when he cannot go there (or is there). */
export function visit(save: SaveData, data: GameData, world: number): SaveData {
  if (world === save.world || !Number.isInteger(world) || world < 1 || world > save.worldsSeen) return save;
  const { [world]: there, ...others } = save.places;
  const place = there ?? newPlace(data, world);
  const view = worldView(data, world);
  const grid = gridForFightLevel(view.board.start, view.board.growth, place.fightLevel);
  const board = place.board ? resizeBoard(place.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
  return { ...save, ...place, board, world, places: { ...others, [save.world]: placeOf(save) } };
}
