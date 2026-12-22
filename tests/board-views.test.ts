import { describe, expect, it } from 'vitest';
import { staleViews, viewKey } from '../src/render/boardViews';
import { breathe, idle, stopActionTweens } from '../src/render/idle';
import { packStamp } from '../src/render/stampPack';
import type { Cell } from '../src/sim/board';

const cells: Cell[] = [{ kind: 'fire', level: 1 }, { kind: 'water', level: 10, champion: true }, null, { kind: 'thumpadon', level: 10, mega: 8 }];
const views = (): Map<number, { key: string; dirty?: boolean }> => new Map([0, 1, 3].map((i) => [i, { key: viewKey(cells[i]!, 140) }]));

describe('which board pictures are made again', () => {
  it('keeps every picture that matches', () => {
    expect(staleViews(cells, views(), 140)).toEqual([]);
  });

  it('throws away a changed, emptied, missing or dirty one only', () => {
    const have = views();
    have.set(0, { key: viewKey({ kind: 'fire', level: 2 }, 140) });
    have.set(2, { key: viewKey({ kind: 'fire', level: 1 }, 140) });
    have.set(9, { key: viewKey({ kind: 'fire', level: 1 }, 140) });
    have.get(3)!.dirty = true;
    expect(staleViews(cells, have, 140).sort()).toEqual([0, 2, 3, 9]);
  });

  it('remakes everything when the cells change size', () => {
    expect(staleViews(cells, views(), 120)).toEqual([0, 1, 3]);
  });

  it('tells lucky, champion and Mega apart', () => {
    const plain = viewKey({ kind: 'fire', level: 10 }, 140);
    for (const extra of [{ lucky: true }, { champion: true }, { mega: 1 }] as const) expect(viewKey({ kind: 'fire', level: 10, ...extra }, 140)).not.toBe(plain);
  });
});

describe('idle breathing', () => {
  it('rests, peaks halfway and comes back, like a yoyo Sine.InOut tween', () => {
    expect([breathe(-100, 900), breathe(0, 900), breathe(450, 900), breathe(900, 900), breathe(1800, 900)].map((v) => +v.toFixed(6))).toEqual([0, 0, 0.5, 1, 0]);
  });
});

describe('settling tweens', () => {
  it('removes action tweens and leaves idle ones', () => {
    const removed: string[] = [];
    const tween = (name: string) => ({ remove: () => removed.push(name) });
    const all = [tween('hop'), idle(tween('glow')), tween('coin')];
    stopActionTweens({ getTweens: () => all });
    expect(removed).toEqual(['hop', 'coin']);
  });
});

describe('packing stamps on a sheet', () => {
  it('fills rows left to right, then says when the sheet is full', () => {
    const first = packStamp({ x: 0, y: 0, rowH: 0 }, 60, 40, 128)!;
    expect(first).toMatchObject({ x: 0, y: 0 });
    const second = packStamp(first.next, 60, 50, 128)!;
    expect(second).toMatchObject({ x: 62, y: 0 });
    const third = packStamp(second.next, 60, 60, 128)!;
    expect(third).toMatchObject({ x: 0, y: 52 });
    expect(packStamp(third.next, 100, 30, 128)).toBeNull();
    expect(packStamp({ x: 0, y: 0, rowH: 0 }, 200, 10, 128)).toBeNull();
  });
});
