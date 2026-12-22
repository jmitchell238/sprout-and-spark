/**
 * The secret monsters' sprite sheets, made by tools/cut-secret-sheet.py into public/assets/anim/. Whatever is there is
 * picked up at build time, so a monster without a sheet yet is simply absent (callers show its still picture).
 */
import { BOB } from './animMath';

export const MONSTER_ACTIONS = ['idle', 'stomp', 'roar'] as const;
export type MonsterAction = (typeof MONSTER_ACTIONS)[number];

/** Where the mouth is: pixels from the feet in the atlas, facing right (y is negative above the ground). */
export interface Anchors {
  cell: { w: number; h: number };
  /** Height of the standing monster in atlas pixels, for choosing a draw scale. */
  bodyHeight: number;
  /** Width of the standing monster, tail included, in atlas pixels (the frame itself is wider: it has room to move). */
  bodyWidth: number;
  /** How far the standing monster reaches behind his feet point, in atlas pixels. */
  bodyLeft: number;
  actions: Record<string, { frames: number; release: number | null; launch: { x: number; y: number }[] }>;
}

export interface ActionDef {
  fps: number;
  loop: boolean;
  /** Frame numbers in play order. */
  sequence: readonly number[];
}

export interface MonsterDef {
  id: string;
  /** Texture key the atlas is loaded under. Frames are named `<action>_<n>`. */
  key: string;
  /** Feet point as a 0..1 origin, from the atlas meta. */
  origin: { x: number; y: number };
  anchors: Anchors;
  actions: Record<MonsterAction, ActionDef>;
}

const ONCE: ActionDef = { fps: 6, loop: false, sequence: [0, 1, 2, 3] };
const ACTIONS: Record<MonsterAction, ActionDef> = { idle: { fps: 3, loop: true, sequence: BOB }, stomp: ONCE, roar: ONCE };

const files = import.meta.glob('../../../public/assets/anim/thumpadon*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const file = (name: string): unknown => files[`../../../public/assets/anim/${name}.json`];

const DEFS: readonly MonsterDef[] = Object.keys(files)
  .filter((path) => path.endsWith('_anchors.json'))
  .flatMap((path) => {
    const id = path.slice(path.lastIndexOf('/') + 1, -'_anchors.json'.length);
    const atlas = file(id) as { meta: { origin: { x: number; y: number } } } | undefined;
    if (!atlas) return [];
    return [{ id, key: `anim_${id}`, origin: atlas.meta.origin, anchors: file(`${id}_anchors`) as Anchors, actions: ACTIONS }];
  });

export function allMonsterDefs(): readonly MonsterDef[] {
  return DEFS;
}

/** The sheet for a monster kind, or null when there is none. */
export function monsterDef(id: string): MonsterDef | null {
  return DEFS.find((d) => d.id === id) ?? null;
}
