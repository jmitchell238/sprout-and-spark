/** James, 2026-12-29: worlds left before 0.0.072 lost their board; give back what he had made there. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { worldView } from '../src/data/worlds';
import { restoreLost, visit } from '../src/save/places';
import { defaultSave, migrateSave, type SaveData } from '../src/save/types';
import { createBoard } from '../src/sim/board';

const data = loadGameData();
const sun = data.worlds.findIndex((w) => w.id === 'sun') + 1;
const view = worldView(data, sun);
const giant = data.worlds[sun - 1]!.unlockGiant!;
/** On Mars, having just restarted the Sun. */
const restarted: SaveData = {
  ...defaultSave(), world: sun, worldsSeen: sun + 1, coins: 7, fightLevel: 3, best: { sun: 2 },
  found: ['sun:1', 'sun:10', 'water:8', 'flare:4', 'flare:2', 'ice:9', `${giant}:10`], mega: { [giant]: 2 },
  board: { cols: 4, rows: 4, cells: [{ kind: 'sun', level: 2 }, ...Array(15).fill(null)] },
};
const pieces = (s: SaveData) => s.board!.cells.filter((c) => c !== null);

describe('a finished world that lost its progress', () => {
  const back = restoreLost(restarted, data);
  it('gets one of the highest of each kind he found there, keeping what is on the board and his coins', () => {
    expect(pieces(back)).toEqual(expect.arrayContaining([
      { kind: 'sun', level: 2 }, { kind: 'sun', level: 10 }, { kind: 'water', level: 8 }, { kind: 'flare', level: 4 }, { kind: giant, level: 10, mega: 2 },
    ]));
    expect(pieces(back)).toHaveLength(5);
    expect(back).toMatchObject({ coins: 7, fightLevel: 51, best: { sun: 10, water: 8 }, world: sun, worldsSeen: sun + 1 });
    expect(back.best.ice).toBeUndefined();
    expect(view.elements.elements.map((e) => e.id)).toContain('sun');
  });
  it('happens once, and the save keeps it', () => {
    expect(restoreLost(back, data)).toBe(back);
    expect(migrateSave(JSON.parse(JSON.stringify(back)))).toEqual(back);
  });
  it('makes room on a full board by giving up the smallest', () => {
    const full = { ...restarted, board: { cols: 4, rows: 4, cells: Array(16).fill({ kind: 'water', level: 1 }) } };
    const out = restoreLost({ ...full, fightLevel: 1 }, data);
    expect(pieces(out)).toEqual(expect.arrayContaining([{ kind: 'sun', level: 10 }, { kind: giant, level: 10, mega: 2 }]));
    expect(out.board!.cells).toHaveLength(out.board!.cols * out.board!.rows);
  });
  it('leaves his furthest world and properly saved worlds alone', () => {
    const furthest = { ...restarted, worldsSeen: sun };
    expect(restoreLost(furthest, data)).toBe(furthest);
    const kept = { ...restarted, fightLevel: 110 };
    expect(restoreLost(kept, data)).toBe(kept);
  });
  it('is applied on travelling back, to a world never kept or kept as a restart', () => {
    const onMars: SaveData = { ...restarted, world: sun + 1, board: createBoard(4, 4), places: {} };
    expect(visit(onMars, data, sun).fightLevel).toBe(51);
    const stored = { ...onMars, places: { [sun]: { board: restarted.board, best: restarted.best, coins: 7, fightLevel: 3, losses: 0, requests: restarted.requests } } };
    expect(visit(stored, data, sun)).toMatchObject({ fightLevel: 51, coins: 7 });
  });
});
