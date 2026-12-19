import { storageKey } from './keys';

/** The four faces: element ids from data/elements.json. */
export const PLAYER_FACES = ['fire', 'water', 'earth', 'air'] as const;
export type PlayerFace = (typeof PLAYER_FACES)[number];

/** Who is playing. A face (an element shape) in a colored ring. No name is needed; kids cannot read. */
export interface Player {
  id: string;
  face: PlayerFace;
  /** Ring color, '#rrggbb'. */
  color: string;
  /** Optional, for a grown-up. */
  name?: string;
}

export interface Profiles {
  players: Player[];
  /** The id of the player whose save is in use, or null before anyone is picked. */
  current: string | null;
}

export const MAX_PLAYERS = 4;

/** Ring colors handed out by slot: player 1 red, 2 yellow, 3 blue, 4 green. */
export const RING_COLORS: readonly string[] = ['#e53935', '#fbc02d', '#1e88e5', '#43a047'];

export const PROFILES_NAME = 'profiles';
export const PROFILES_KEY = storageKey(PROFILES_NAME);

export function playerId(n: number): string {
  return `p${n}`;
}

/** Logical name of a player's save. */
export function saveNameFor(id: string): string {
  return `save.${id}`;
}

/** Full storage key of a player's save. */
export function saveKeyFor(id: string): string {
  return storageKey(saveNameFor(id));
}

export function emptyProfiles(): Profiles {
  return { players: [], current: null };
}

function isFace(value: unknown): value is PlayerFace {
  return typeof value === 'string' && (PLAYER_FACES as readonly string[]).includes(value);
}

function slotOf(id: string): number {
  return Number(id.slice(1));
}

/** One player from stored data, or null when it is not usable. */
export function readPlayer(value: unknown): Player | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !/^p[1-4]$/.test(item.id) || !isFace(item.face)) return null;
  const color = typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : RING_COLORS[slotOf(item.id) - 1]!;
  const player: Player = { id: item.id, face: item.face, color };
  if (typeof item.name === 'string' && item.name.trim() !== '') player.name = item.name.trim().slice(0, 20);
  return player;
}

/** Read the stored player list. Anything missing or broken is dropped; at most 4 players, no duplicate ids. */
export function profilesFrom(raw: unknown): Profiles {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return emptyProfiles();
  const source = raw as Record<string, unknown>;
  const players: Player[] = [];
  for (const entry of Array.isArray(source.players) ? (source.players as unknown[]) : []) {
    const player = readPlayer(entry);
    if (player && !players.some((p) => p.id === player.id)) players.push(player);
  }
  players.sort((a, b) => a.id.localeCompare(b.id));
  const current = typeof source.current === 'string' && players.some((p) => p.id === source.current) ? source.current : null;
  return { players: players.slice(0, MAX_PLAYERS), current };
}

export function canAddPlayer(profiles: Profiles): boolean {
  return profiles.players.length < MAX_PLAYERS;
}

/** Add the next free player with this face (up to 4). Returns the same list when full. */
export function addPlayer(profiles: Profiles, face: PlayerFace): Profiles {
  if (!canAddPlayer(profiles)) return profiles;
  for (let n = 1; n <= MAX_PLAYERS; n++) {
    if (!profiles.players.some((p) => p.id === playerId(n))) {
      const players = [...profiles.players, { id: playerId(n), face, color: RING_COLORS[n - 1]! }].sort((a, b) => a.id.localeCompare(b.id));
      return { ...profiles, players };
    }
  }
  return profiles;
}

/** Put this player in the list (replacing one with the same id). Returns the same list when there is no room. */
export function withPlayer(profiles: Profiles, player: Player): Profiles {
  const others = profiles.players.filter((p) => p.id !== player.id);
  if (others.length >= MAX_PLAYERS) return profiles;
  return { ...profiles, players: [...others, player].sort((a, b) => a.id.localeCompare(b.id)) };
}

/** Make a player current. An unknown id changes nothing. */
export function switchPlayer(profiles: Profiles, id: string): Profiles {
  return profiles.players.some((p) => p.id === id) ? { ...profiles, current: id } : profiles;
}
