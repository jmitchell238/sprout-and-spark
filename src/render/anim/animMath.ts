/** Pure helpers for monster animation: no Phaser, so they can be tested in plain Node. Ported from Leafguard. */

export type Facing = 'left' | 'right';

/** The idle ping-pong: out to the last frame and back. */
export const BOB: readonly number[] = [0, 1, 2, 3, 2, 1];

/**
 * Which step of a flip-book is showing after `elapsedMs`.
 * A looping clip wraps. A clip that does not loop returns -1 once its last frame has been shown for a full frame.
 */
export function frameIndexAt(elapsedMs: number, frameCount: number, fps: number, loop: boolean): number {
  if (frameCount <= 0 || fps <= 0) return -1;
  const n = Math.floor((Math.max(0, elapsedMs) * fps) / 1000);
  if (loop) return n % frameCount;
  return n >= frameCount ? -1 : n;
}

/**
 * Where a clip is after `elapsedMs`: the frame number to show, whether a one-shot is over, and whether the release
 * frame has been reached (also true when a long frame jumped right past the end).
 */
export function stepPlayback(
  elapsedMs: number,
  sequence: readonly number[],
  fps: number,
  loop: boolean,
  release: number | null,
): { frame: number; done: boolean; released: boolean } {
  const i = frameIndexAt(elapsedMs, sequence.length, fps, loop);
  const done = i < 0;
  const frame = sequence[done ? sequence.length - 1 : i] ?? 0;
  return { frame, done, released: release != null && (done || frame >= release) };
}

/** A launch point stored for a right-facing frame, as `facing` shows it (x is mirrored when facing left). */
export function mirrorLaunch(point: { x: number; y: number }, facing: Facing): { x: number; y: number } {
  return { x: facing === 'left' ? -point.x : point.x, y: point.y };
}

/** The world position of a launch point stored for a right-facing frame, for a monster standing at `feet` drawn at `scale`. */
export function launchWorld(
  feet: { x: number; y: number },
  point: { x: number; y: number },
  scale: number,
  facing: Facing,
): { x: number; y: number } {
  const p = mirrorLaunch(point, facing);
  return { x: feet.x + p.x * scale, y: feet.y + p.y * scale };
}
