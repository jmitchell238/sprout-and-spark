import type Phaser from 'phaser';
import { launchWorld, stepPlayback } from './animMath';
import type { Facing } from './animMath';
import type { MonsterAction, MonsterDef } from './monsterDefs';

/**
 * Plays one secret monster's sprite-sheet actions (ported from Leafguard). Every frame shares one canvas size and feet
 * point, so switching actions never jumps. A one-shot action (stomp, roar) returns to `idle` when it ends. Facing left
 * is flipX around the feet. The owner calls `update` every frame, and checks `scene.textures.exists(def.key)` first.
 */
export class MonsterSprite {
  readonly image: Phaser.GameObjects.Image;
  /** Called once per stomp or roar: on the impact or blast frame, with the mouth's position in the world. */
  onRelease: ((at: { x: number; y: number }, action: MonsterAction) => void) | null = null;
  private action: MonsterAction = 'idle';
  private elapsed = 0;
  private rate = 1;
  private frame = 0;
  private facing: Facing = 'right';
  private released = false;

  /** `x`,`y` is the monster's feet. */
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private scale: number,
    private readonly def: MonsterDef,
  ) {
    this.image = scene.add.image(x, y, def.key, 'idle_0').setOrigin(def.origin.x, def.origin.y).setScale(scale);
  }

  get current(): MonsterAction {
    return this.action;
  }

  /** The sheet this monster plays. */
  get sheet(): MonsterDef {
    return this.def;
  }

  /** The action and frame number now showing. */
  get pose(): { action: MonsterAction; frame: number } {
    return { action: this.action, frame: this.frame };
  }

  /** `rate` above 1 plays faster, below 1 slower. */
  play(action: MonsterAction, options: { rate?: number } = {}): void {
    this.action = action;
    this.rate = options.rate && options.rate > 0 ? options.rate : 1;
    this.elapsed = 0;
    this.released = false;
    this.show(this.def.actions[action].sequence[0] ?? 0);
  }

  setScale(scale: number): void {
    this.scale = scale;
    this.image.setScale(scale);
  }

  face(side: Facing): void {
    this.facing = side;
    this.image.setFlipX(side === 'left');
  }

  update(deltaMs: number): void {
    this.elapsed += deltaMs * this.rate;
    const action = this.action;
    const { sequence, fps, loop } = this.def.actions[action];
    const step = stepPlayback(this.elapsed, sequence, fps, loop, this.releaseFrame(action));
    this.show(step.frame);
    if (step.released && !this.released) {
      this.released = true;
      this.onRelease?.(this.launchPoint(), action);
      // The listener may have started something else.
      if (this.action !== action || this.elapsed === 0) return;
    }
    if (step.done) this.play('idle');
  }

  /** The mouth in the world: of the release frame for a stomp or roar, of the frame now showing for idle. */
  launchPoint(): { x: number; y: number } {
    const n = this.releaseFrame(this.action) ?? this.frame;
    const point = this.def.anchors.actions[this.action]?.launch[n] ?? { x: 0, y: 0 };
    return launchWorld({ x: this.image.x, y: this.image.y }, point, this.scale, this.facing);
  }

  destroy(): void {
    this.image.destroy();
  }

  private releaseFrame(action: MonsterAction): number | null {
    return this.def.anchors.actions[action]?.release ?? null;
  }

  private show(frame: number): void {
    this.frame = frame;
    this.image.setFrame(`${this.action}_${frame}`);
  }
}
