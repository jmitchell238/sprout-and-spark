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

/**
 * The game as `world` sees it. The same object comes back when it already is that world. Elements, creatures, mixes,
 * eggs and giants are cut down to what can exist there, and fight teams swap in the world's elements.
 */
export function worldView(data: GameData, world: number): GameData {
  const n = clampWorld(data, world);
  return n === data.world ? data : buildView(data, n);
}

export function buildView(data: Omit<GameData, 'world' | 'elements' | 'creatures' | 'mixes' | 'eggs' | 'fights' | 'secret'>, world: number): GameData {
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
  return {
    ...data,
    world,
    elements: { ...full.elements, elements },
    creatures: { creatures: full.creatures.creatures.filter((c) => here.has(c.element)), hybrids },
    mixes: { mixes },
    eggs: { ...full.eggs, elementWeights: Object.fromEntries(Object.entries(full.eggs.elementWeights).filter(([id]) => here.has(id))) },
    fights: {
      ...full.fights,
      fights: full.fights.fights.map((f) => ({ ...f, enemies: f.enemies.map((e) => ({ ...e, element: swap.get(e.element) ?? e.element })) })),
    },
    secret: { ...full.secret, unlock: def.unlockGiant ?? full.secret.unlock, forms: full.secret.forms.filter((f) => canMake(f.a) && canMake(f.b)) },
  };
}
