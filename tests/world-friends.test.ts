import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/load';
import { updateFriends, swapFriend } from '../src/save/friends';
import { setWorld } from '../src/save/debug';
import { defaultSave, type SaveData } from '../src/save/types';
import { createBoard } from '../src/sim/board';
import type { Request } from '../src/sim/requests';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';

const data = loadGameData();
const snow = rulesFromData(data, 2);
const wish = (type: Request['type'], kind: string, level: number, progress = 0): Request => ({ type, kind, level, count: 1, progress, face: 'fire:1' });
const played: SaveData = {
  ...defaultSave(),
  fightLevel: 45,
  best: { fire: 10, ice: 9, water: 10, earth: 9, air: 9 },
  found: ['fire:9', 'fire:10', 'ice:9', 'water:10', 'lava:10', 'thumpadon:10'],
  board: createBoard(5, 5),
  requests: [wish('make', 'fire', 9), wish('make', 'lava', 9), wish('champion', 'fire', 10)],
};

describe('friends in another world', () => {
  it('replaces wishes for creatures that cannot be made there, and keeps a finished one', () => {
    const { save } = updateFriends(setWorld(played, data, 2), mulberry32(3), snow);
    for (const r of save.requests) expect(['fire', 'lava', 'lightning', 'steam']).not.toContain(r!.kind);
    const done = { ...played, requests: [wish('make', 'fire', 9, 1), played.requests[1], played.requests[2]] as SaveData['requests'] };
    expect(updateFriends(setWorld(done, data, 2), mulberry32(3), snow).save.requests[0]).toEqual(done.requests[0]);
  });

  it('only ever asks for what that world has, and nothing about its giant before he is found', () => {
    const kinds = new Set(['', ...snow.egg.elements.map((e) => e.id), ...snow.mixes.map((m) => m.result)]);
    const rng = mulberry32(8);
    let { save } = updateFriends(setWorld(played, data, 2), rng, snow);
    for (let i = 0; i < 600; i++) {
      save = swapFriend(save, i % 3, rng, snow)!;
      const r = save.requests[i % 3]!;
      expect(r.type).not.toBe('feed');
      expect(kinds.has(r.kind), r.kind).toBe(true);
      expect(kinds.has(r.face.split(':')[0]!), r.face).toBe(true);
    }
  });
});
