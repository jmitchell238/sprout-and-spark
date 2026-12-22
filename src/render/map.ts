/**
 * Pure helpers for the level map. No Phaser, no DOM: only maths on plain values, so Vitest can test them.
 * The map is a gentle winding path left to right across a world wider than the screen.
 */
export type NodeState = 'done' | 'current' | 'locked';

export interface MapNode {
  level: number;
  state: NodeState;
  /** A boss level (every 10th, or a giant's). */
  boss: boolean;
  /** A giant boss level (only for a player who has unlocked them). */
  giant: boolean;
  x: number;
  y: number;
  /** Side of the tap target (at least 110; a boss is bigger). */
  size: number;
}

export const MAP_SPACING = 260;
export const MAP_MARGIN = 220;
export const MAP_MID_Y = 640;
export const MAP_WAVE = 190;
export const MAP_NODE_SIZE = 130;
export const MAP_CURRENT_SIZE = 190;
export const MAP_BOSS_SIZE = 210;
/** Levels shown behind the current one, and the least shown ahead of it. */
export const MAP_BEHIND = 6;
export const MAP_AHEAD = 12;
/** A press that moves less than this many world units is a tap, not a drag. */
export const MAP_TAP_SLOP = 20;

export function isBossLevel(level: number): boolean {
  return level % 10 === 0;
}

/** The first boss level at or after `level`. */
export function nextBossLevel(level: number): number {
  return Math.ceil(level / 10) * 10;
}

/**
 * Nodes from `currentLevel - 6` (at least 1) up to `currentLevel + count` (at least 12 ahead, and always through the
 * next boss). Done before the current level, locked after it.
 */
export function mapNodes(currentLevel: number, count = MAP_AHEAD, isGiant: (level: number) => boolean = () => false): MapNode[] {
  const current = Math.max(1, Math.floor(currentLevel));
  const first = Math.max(1, current - MAP_BEHIND);
  const last = Math.max(current + Math.max(count, MAP_AHEAD), nextBossLevel(current + 1));
  const nodes: MapNode[] = [];
  for (let level = first; level <= last; level++) {
    const i = level - first;
    const giant = isGiant(level);
    const boss = giant || isBossLevel(level);
    const state: NodeState = level < current ? 'done' : level === current ? 'current' : 'locked';
    nodes.push({
      level,
      state,
      boss,
      giant,
      x: MAP_MARGIN + i * MAP_SPACING,
      y: MAP_MID_Y + Math.sin(i * 0.85) * MAP_WAVE,
      size: boss ? MAP_BOSS_SIZE : state === 'current' ? MAP_CURRENT_SIZE : MAP_NODE_SIZE,
    });
  }
  return nodes;
}

/** Width of the whole map world for these nodes. */
export function mapWorldWidth(nodes: MapNode[]): number {
  const last = nodes[nodes.length - 1];
  return last ? last.x + MAP_MARGIN : 0;
}

/** Keep a scroll position inside the map (never negative, never past the last node). */
export function clampScroll(scroll: number, worldW: number, viewW: number): number {
  return Math.max(0, Math.min(scroll, Math.max(0, worldW - viewW)));
}

/** The scroll that puts the current node near the left third of a screen `viewW` wide. */
export function mapScrollFor(currentLevel: number, viewW: number): number {
  const nodes = mapNodes(currentLevel);
  const cur = nodes.find((n) => n.state === 'current');
  if (!cur) return 0;
  return clampScroll(cur.x - viewW / 3, mapWorldWidth(nodes), viewW);
}
