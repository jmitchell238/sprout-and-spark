/**
 * Idle motions keep running while a new action settles the board. The many small ones on creatures (glow pulses,
 * orbiting sparkles) are not tweens at all: one `update` per scene drives them, which costs far less than a hundred
 * tweens and leaves them alone when tweens are stopped. The few on the board's buttons are tweens passed through `idle`;
 * every other tween is an action's animation and is thrown away.
 */
import type Phaser from 'phaser';

interface Removable {
  remove(): unknown;
}

const idleTweens = new WeakSet<object>();

export function idle<T extends object>(tween: T): T {
  idleTweens.add(tween);
  return tween;
}

/** Stop every tween of this manager except the idle ones. */
export function stopActionTweens(manager: { getTweens(): Removable[] }): void {
  for (const tween of manager.getTweens()) if (!idleTweens.has(tween)) tween.remove();
}

/** How far along a breathing motion is at `ms`: 0 at rest, 1 after `half` ms, back to 0, eased like Sine.InOut. */
export function breathe(ms: number, half: number): number {
  return ms <= 0 ? 0 : 0.5 - 0.5 * Math.cos((Math.PI * ms) / half);
}

/** Moves one object to where it should be `ms` after it started. */
type Motion = (ms: number) => void;

const motions = new WeakMap<Phaser.Scene, Map<Motion, number>>();

function motionsOf(scene: Phaser.Scene): Map<Motion, number> {
  let list = motions.get(scene);
  if (!list) {
    const made = new Map<Motion, number>();
    motions.set(scene, (list = made));
    // The listener stays for the life of the scene; the list empties as the objects are destroyed.
    scene.events.on('update', (_time: number, delta: number) => {
      const step = delta * scene.tweens.timeScale;
      for (const [motion, ms] of made) {
        made.set(motion, ms + step);
        motion(ms + step);
      }
    });
  }
  return list;
}

/** Run `motion` every frame until `obj` is destroyed. */
export function animate(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject, motion: Motion): void {
  const list = motionsOf(scene);
  list.set(motion, 0);
  motion(0);
  obj.once('destroy', () => list.delete(motion));
}
