/** Worlds: one game, seen through the four elements of one world. Pure. */
import type { GameData, WorldDef } from './schema';

export function clampWorld(data: Pick<GameData, 'worlds'>, world: number): number {
  return Number.isInteger(world) && world >= 1 ? Math.min(world, data.worlds.length) : 1;
}

export function worldDef(data: GameData): WorldDef {
  return data.worlds[data.world - 1]!;
}

/** The background picture a screen uses in this view's world. */
export function backgroundFor(data: GameData, screen: string): string {
  return worldDef(data).backgrounds[screen] ?? screen;
}

/** The UI piece a screen uses in this view's world. */
export function uiFor(data: GameData, piece: string): string {
  return worldDef(data).ui[piece] ?? piece;
}

/** The color between the board's tiles in this view's world. */
export function backingColor(data: GameData): number {
  return parseInt(worldDef(data).backing.slice(1), 16);
}

/**
 * The game as `world` sees it. The same object comes back when it already is that world. Elements, creatures, mixes,
 * eggs and giants are cut down to what can exist there, and fight teams swap in the world's elements.
 */
export function worldView(data: GameData, world: number): GameData {
  const n = clampWorld(data, world);
  return n === data.world ? data : buildView(data, n);
}

export function buildView(data: Omit<GameData, 'world' | 'elements' | 'creatures' | 'mixes' | 'eggs' | 'fights' | 'secret' | 'board'>, world: number): GameData {
  const { full, worlds } = data;
  const def = worlds[world - 1]!;
  const order = def.elements;
  const elements = order.flatMap((id) => {
    const element = full.elements.elements.find((e) => e.id === id);
    return element ? [{ ...element, beats: def.beats[id] ?? element.beats }] : [];
  });
  const here = new Set(order);
  const place = (a: string, b: string): number => {
    const [i, j] = [order.indexOf(a), order.indexOf(b)];
    return Math.min(i, j) * order.length + Math.max(i, j);
  };
  const mixes = full.mixes.mixes.filter((m) => here.has(m.a) && here.has(m.b)).sort((x, y) => place(x.a, x.b) - place(y.a, y.b));
  const results = new Set(mixes.map((m) => m.result));
  const hybrids = full.creatures.hybrids.filter((h) => results.has(h.id));
  const canMake = (kind: string): boolean => here.has(kind) || results.has(kind);
  // A world's element takes the place of the first world's element at the same spot.
  const swap = new Map(worlds[0]!.elements.map((id, i) => [id, order[i]!]));
  const unlock = def.unlockGiant ?? full.secret.unlock;
  // The unlock giant comes first: in the book, and in the turns the giant bosses take.
  const forms = full.secret.forms.filter((f) => canMake(f.a) && canMake(f.b)).sort((x, y) => Number(y.id === unlock) - Number(x.id === unlock));
  const start = def.start ?? full.board.start;
  const growth = def.start ? full.board.growth.filter((g) => g.cols * g.rows > start.cols * start.rows) : full.board.growth;
  return {
    ...data,
    world,
    // A bigger first board skips the growth steps it already covers.
    board: { ...full.board, start, growth },
    elements: { ...full.elements, elements },
    creatures: { creatures: full.creatures.creatures.filter((c) => here.has(c.element)), hybrids },
    mixes: { mixes },
    eggs: { ...full.eggs, levelBelowBest: def.levelBelowBest ?? full.eggs.levelBelowBest, elementWeights: Object.fromEntries(Object.entries(full.eggs.elementWeights).filter(([id]) => here.has(id))) },
    fights: {
      ...full.fights,
      fights: full.fights.fights.map((f) => {
        // One enemy per board cell: on a bigger first board the early teams go round again.
        const size = Math.max(f.enemies.length, def.start && f.level < (growth[0]?.atFightLevel ?? Infinity) ? start.cols * start.rows : 0);
        const enemies = Array.from({ length: size }, (_, i) => f.enemies[i % f.enemies.length]!);
        return { ...f, enemies: enemies.map((e) => ({ ...e, element: swap.get(e.element) ?? e.element })) };
      }),
    },
    secret: { ...full.secret, unlock, forms },
  };
}
