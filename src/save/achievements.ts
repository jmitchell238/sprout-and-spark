/**
 * What there is to achieve in a world (James, 2026-12-29): find every character there, and crown every kind (two level
 * 10s made into a champion). The collection is one for all worlds, so the elements a world shares count wherever made.
 */
import type { GameData } from '../data/schema';
import { worldView } from '../data/worlds';
import { bookPages } from '../render/book';

export interface KindProgress {
  kind: string;
  /** Characters of this kind: found out of all. */
  found: number;
  total: number;
  crowned: boolean;
}

export interface WorldProgress {
  /** The world's elements and mixes. */
  kinds: KindProgress[];
  /** Its giants, found or not. */
  giants: { id: string; found: boolean }[];
  done: number;
  total: number;
  /** Whole percent, rounded down: 100 only when everything is done. */
  percent: number;
}

export function worldProgress(save: { found: string[]; champions: string[] }, data: GameData, world: number): WorldProgress {
  const view = worldView(data, world);
  const found = new Set(save.found);
  const kinds: KindProgress[] = [];
  for (const slot of bookPages(view).flatMap((page) => page.slots)) {
    let entry = kinds.find((k) => k.kind === slot.kind);
    if (!entry) kinds.push((entry = { kind: slot.kind, found: 0, total: 0, crowned: save.champions.includes(slot.kind) }));
    entry.total++;
    const [from, to] = slot.levels;
    if (Array.from({ length: to - from + 1 }, (_, i) => from + i).some((level) => found.has(`${slot.kind}:${level}`))) entry.found++;
  }
  const giants = [...view.secret.forms, view.secret.finale].map(({ id }) => ({ id, found: found.has(`${id}:${view.elements.maxLevel}`) }));
  const done = kinds.reduce((n, k) => n + k.found + (k.crowned ? 1 : 0), 0) + giants.filter((g) => g.found).length;
  const total = kinds.reduce((n, k) => n + k.total + 1, 0) + giants.length;
  return { kinds, giants, done, total, percent: Math.floor((100 * done) / total) };
}
