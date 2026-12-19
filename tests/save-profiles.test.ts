import { expect, test } from 'vitest';
import { MAX_PLAYERS, addPlayer, canAddPlayer, emptyProfiles, profilesFrom, saveKeyFor, switchPlayer, withPlayer } from '../src/save/profiles';
import { SAVE_PREFIX, storageKey } from '../src/save/keys';

test('a new list is empty and players get the next free slot, face and ring color', () => {
  let p = emptyProfiles();
  expect(p.players).toEqual([]);
  p = addPlayer(p, 'water');
  p = addPlayer(p, 'air');
  expect(p.players.map((x) => [x.id, x.face])).toEqual([['p1', 'water'], ['p2', 'air']]);
  expect(p.players[0]!.color).toMatch(/^#[0-9a-f]{6}$/);
  expect(p.players[0]!.color).not.toBe(p.players[1]!.color);
});

test('up to 4 players are enforced', () => {
  let p = emptyProfiles();
  for (const face of ['fire', 'water', 'earth', 'air'] as const) p = addPlayer(p, face);
  expect(p.players).toHaveLength(MAX_PLAYERS);
  expect(canAddPlayer(p)).toBe(false);
  expect(addPlayer(p, 'fire')).toBe(p);
  expect(withPlayer(p, { id: 'p9', face: 'fire', color: '#ff0000' })).toBe(p);
  const many = profilesFrom({ players: ['p1', 'p2', 'p3', 'p4'].flatMap((id) => [{ id, face: 'fire' }, { id: id + 'x', face: 'fire' }]) });
  expect(many.players).toHaveLength(4);
});

test('a freed slot is reused', () => {
  const p = profilesFrom({ players: [{ id: 'p1', face: 'fire' }, { id: 'p3', face: 'earth' }] });
  expect(addPlayer(p, 'air').players.map((x) => x.id)).toEqual(['p1', 'p2', 'p3']);
});

test('stored lists are cleaned: bad faces, ids, colors, duplicates and unknown current', () => {
  const p = profilesFrom({
    players: [
      { id: 'p1', face: 'fire', color: 'nope', name: '  Ana  ' },
      { id: 'p1', face: 'water' },
      { id: 'p2', face: 'dragon' },
      { id: 'p7', face: 'air' },
      'junk',
    ],
    current: 'p2',
  });
  expect(p.players).toHaveLength(1);
  expect(p.players[0]).toMatchObject({ id: 'p1', face: 'fire', name: 'Ana' });
  expect(p.players[0]!.color).toMatch(/^#[0-9a-f]{6}$/i);
  expect(p.current).toBeNull();
  expect(profilesFrom('garbage')).toEqual(emptyProfiles());
});

test('switching to an unknown player changes nothing', () => {
  const p = addPlayer(emptyProfiles(), 'fire');
  expect(switchPlayer(p, 'p3')).toBe(p);
  expect(switchPlayer(p, 'p1').current).toBe('p1');
});

test('storage keys start with the prefix', () => {
  expect(SAVE_PREFIX).toBe('sprout-and-spark');
  expect(storageKey('profiles').startsWith(SAVE_PREFIX)).toBe(true);
  for (const id of ['p1', 'p2', 'p3', 'p4']) expect(saveKeyFor(id).startsWith(SAVE_PREFIX)).toBe(true);
});
