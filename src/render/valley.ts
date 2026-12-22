/** Who lives in Giant Valley and where each one stands. Pure: no Phaser. */
import type { GameData } from '../data/schema';
import type { SaveData } from '../save/types';
import { WORLD_H } from './feel';
import { megaScale } from './megaLook';

export type ResidentType = 'giant' | 'champion' | 'baby' | 'friend';

export interface Resident {
  type: ResidentType;
  kind: string;
  level: number;
  mega: number;
  /** Where the feet are, from the valley's left end. */
  x: number;
  y: number;
  /** Height of the standing picture. */
  h: number;
  facing: 'left' | 'right';
}

/** One more little creature moves in for this many wishes that came true. */
export const WISHES_PER_FRIEND = 3;
export const MAX_FRIENDS = 30;

const EDGE = 330;
const GIANT_STEP = 560;
const GIANT_H = 430;
const FINALE_H = 500;
const CHAMPION_STEP = 330;
const CHAMPION_H = 230;
const BABY_H = 170;
const FRIEND_STEP = 210;
const FRIEND_H = 135;
/** The back row, the middle row and the front row (feet). */
const GIANT_Y = WORLD_H * 0.66;
const CHAMPION_Y = WORLD_H * 0.83;
const FRIEND_Y = WORLD_H * 0.95;

/** His giants, of every world, in book order. */
export function valleyGiants(save: SaveData, data: GameData): string[] {
  const { forms, finale, level } = data.full.secret;
  return [...forms.map((f) => f.id), finale.id].filter((id) => save.found.includes(`${id}:${level}`));
}

/** The valley opens with the first giant. */
export function valleyOpen(save: SaveData, data: GameData): boolean {
  return valleyGiants(save, data).length > 0;
}

/** Everybody, back row first (so later ones are drawn in front), and how wide the valley is. */
export function valleyResidents(save: SaveData, data: GameData, viewW: number): { residents: Resident[]; width: number } {
  const { elements, creatures, secret } = data.full;
  const giants = valleyGiants(save, data);
  const champions = save.champions.filter((kind) => elements.elements.some((e) => e.id === kind) || creatures.hybrids.some((h) => h.id === kind));
  const small = save.found.filter((key) => {
    const [kind = '', level = ''] = key.split(':');
    return Number(level) < elements.maxLevel && !kind.startsWith(secret.unlock) && (elements.elements.some((e) => e.id === kind) || creatures.hybrids.some((h) => h.id === kind));
  });
  const friends = Math.min(MAX_FRIENDS, small.length, Math.floor(save.requestsDone / WISHES_PER_FRIEND));
  const babies = save.buddies.filter((kind) => secret.forms.some((f) => f.id === kind));

  const width = Math.max(viewW, 2 * EDGE + GIANT_STEP * (giants.length - 1), 2 * EDGE + CHAMPION_STEP * (champions.length + babies.length - 1), 2 * EDGE + FRIEND_STEP * (friends - 1));
  /** Evenly over the whole valley, so no end of it is empty. */
  const spread = (n: number, i: number): number => (n === 1 ? viewW / 2 : EDGE + ((width - 2 * EDGE) * i) / (n - 1));
  const facing = (i: number): 'left' | 'right' => (i % 3 === 1 ? 'left' : 'right');

  const out: Resident[] = giants.map((kind, i) => {
    const mega = save.mega[kind] ?? 0;
    const h = (kind === secret.finale.id ? FINALE_H : GIANT_H) * megaScale(mega, secret.mega.max);
    return { type: 'giant', kind, level: secret.level, mega, x: spread(giants.length, i), y: GIANT_Y + (i % 2) * 50, h, facing: facing(i) };
  });
  const middle = [...babies.map((kind) => ({ type: 'baby' as const, kind })), ...champions.map((kind) => ({ type: 'champion' as const, kind }))];
  middle.forEach((m, i) =>
    out.push({ ...m, level: m.type === 'baby' ? secret.level : elements.maxLevel, mega: 0, x: spread(middle.length, i), y: CHAMPION_Y + (i % 2) * 34, h: m.type === 'baby' ? BABY_H : CHAMPION_H, facing: facing(i + 1) }),
  );
  for (let i = 0; i < friends; i++) {
    // In the order he found them, so who moved in stays.
    const [kind = '', level = ''] = small[i]!.split(':');
    out.push({ type: 'friend', kind, level: Number(level), mega: 0, x: spread(friends, i) + (i % 2 ? 40 : -40), y: FRIEND_Y + (i % 2) * 26, h: FRIEND_H, facing: facing(i) });
  }
  return { residents: out, width };
}

/** The front-most resident under a point of the valley, or -1. */
export function residentAt(residents: readonly Resident[], x: number, y: number): number {
  for (let i = residents.length - 1; i >= 0; i--) {
    const r = residents[i]!;
    if (Math.abs(x - r.x) <= r.h * 0.45 && y <= r.y + 20 && y >= r.y - r.h) return i;
  }
  return -1;
}
