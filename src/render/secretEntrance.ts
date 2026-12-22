/**
 * The secret monster's entrance: the two champions fly together, the screen goes dark, footsteps, glowing eyes, the
 * monster large in the middle stomping and roaring, then he shrinks to his cell. Pictures only: everything it makes goes
 * into `layer`, so removing the layer's children (and resetting the camera) ends it at any moment. The sim and the save
 * are already done before it starts.
 */
import Phaser from 'phaser';
import type { GameData } from '../data/schema';
import { audioBus } from '../audio/audio';
import { MonsterSprite } from './anim/MonsterSprite';
import { monsterDef } from './anim/monsterDefs';
import { ART_ENABLED } from './art';
import { ART_SIZE_PER_RADIUS, colorForKind, makeCreatureArt } from './draw';
import { entranceTimeline, secretSpriteFit } from './entranceTimeline';
import { levelScale, WORLD_H } from './feel';

export { entranceTimeline } from './entranceTimeline';

/** How tall the monster stands in the middle of the screen, and where his feet are (shares of the world height). */
const BIG_BODY = 0.6;
const BIG_FEET = 0.82;
/** A still picture stands in when there is no sheet; a secret's still is this many times the radius across. */
const STILL_PER_RADIUS = ART_SIZE_PER_RADIUS * levelScale(10) * 1.35;
/** Where the eyes are in each sheet's standing frame: pixels from the feet, facing right. Read off the sheets by eye. */
const EYES: Record<string, { x: number; y: number }> = {
  thumpadon: { x: 42, y: -226 },
  thumpadon_tidal: { x: 42, y: -194 },
  thumpadon_storm: { x: 44, y: -216 },
  thumpadon_grove: { x: 93, y: -176 },
  thumpadon_mist: { x: 38, y: -264 },
  thumpadon_prism: { x: 0, y: -212 },
};
const EYE_GAP = 26;
const DARK = 0x0d0716;
const DARK_ALPHA = 0.92;
const LIFTED_ALPHA = 0.4;
/** The scrim is bigger than the world so a camera shake never shows its edge. */
const OVERSCAN = 200;
const STOMP_MS = 667;

export interface EntranceOptions {
  data: GameData;
  /** The layer above the board that everything is drawn in. */
  layer: Phaser.GameObjects.Container;
  /** The new monster's id. */
  kind: string;
  /** The long version, for the very first Thumpadon. */
  first: boolean;
  /** The two champions: their kinds and where each picture starts. */
  parents: { kind: string; level: number; x: number; y: number }[];
  /** Center and side of the cell he ends up in. */
  cell: { x: number; y: number; size: number };
  pieceRadius: number;
  /** True while this entrance is still the current action. */
  alive: () => boolean;
  /** A tap skips it. */
  onSkip: () => void;
  /** It ran to the end. */
  onDone: () => void;
}

export function playSecretEntrance(scene: Phaser.Scene, o: EntranceOptions): void {
  const t = entranceTimeline(o.first);
  const { layer, alive } = o;
  const w = scene.scale.width;
  const mid = { x: w / 2, y: WORLD_H / 2 };
  const at = (ms: number, fn: () => void): void => {
    scene.time.delayedCall(ms, () => {
      if (alive()) fn();
    });
  };

  const scrim = scene.add.rectangle(mid.x, mid.y, w + OVERSCAN * 2, WORLD_H + OVERSCAN * 2, DARK, 1).setAlpha(0).setInteractive();
  scrim.on('pointerdown', () => o.onSkip());
  layer.add(scrim);
  scene.tweens.add({ targets: scrim, alpha: DARK_ALPHA, duration: t.darkMs, ease: 'Sine.In' });

  // The two champions fly together and are swallowed by the dark.
  for (const p of o.parents) {
    const art = makeCreatureArt(scene, o.data, p.kind, p.level, o.pieceRadius, { champion: true, labelPx: Math.round(o.cell.size * 0.3) });
    const pic = scene.add.container(p.x, p.y, [art]);
    layer.add(pic);
    scene.tweens.add({
      targets: pic,
      x: mid.x,
      y: mid.y,
      duration: t.darkMs,
      ease: 'Sine.In',
      onComplete: () => scene.tweens.add({ targets: pic, scale: 0.1, alpha: 0, duration: 180, onComplete: () => pic.destroy() }),
    });
  }

  const feetY = WORLD_H * BIG_FEET;
  const def = ART_ENABLED ? monsterDef(o.kind) : null;
  const sheet = def && scene.textures.exists(def.key) ? def : null;
  const bigScale = sheet ? (WORLD_H * BIG_BODY) / sheet.anchors.bodyHeight : 1;
  const stillSize = (WORLD_H * BIG_BODY) / 0.95;

  for (const step of t.steps) {
    at(step.at, () => {
      audioBus.play('stomp');
      scene.cameras.main.shake(320, step.shake, true);
      // A ring of dust where the foot lands, so the step can be seen in the dark.
      const ring = scene.add.ellipse(mid.x, feetY, 260, 60).setStrokeStyle(14, 0x9e8f80, 0.8).setScale(0.3);
      layer.add(ring);
      scene.tweens.add({ targets: ring, scale: 1 + step.shake * 120, alpha: 0, duration: 450, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    });
  }

  const eyes: Phaser.GameObjects.Container[] = [];
  at(t.eyesAt, () => {
    const eye = EYES[o.kind] ?? { x: 0, y: -210 };
    const x = sheet ? mid.x + eye.x * bigScale : mid.x + stillSize * 0.18;
    const y = sheet ? feetY + eye.y * bigScale : feetY - stillSize * 0.75;
    const gap = sheet ? EYE_GAP * bigScale : stillSize * 0.12;
    for (const dx of [-gap / 2, gap / 2]) {
      const halo = scene.add.ellipse(0, 0, 90, 56, 0xffa000, 0.35);
      const iris = scene.add.ellipse(0, 0, 44, 26, 0xffee58);
      const pupil = scene.add.ellipse(0, 0, 8, 24, 0x4e342e);
      const glow = scene.add.container(x + dx, y, [halo, iris, pupil]).setScale(1, 0.05);
      layer.add(glow);
      eyes.push(glow);
      scene.tweens.add({ targets: glow, scaleY: 1, duration: 200, ease: 'Back.Out' });
      scene.tweens.add({ targets: halo, alpha: 0.15, scale: 1.25, duration: 220, yoyo: true, repeat: -1 });
    }
  });

  let monster: Phaser.GameObjects.Container | null = null;
  let sprite: MonsterSprite | null = null;
  at(t.appearAt, () => {
    // The monster lives in a container at his feet, so one tween can carry him to his cell.
    monster = scene.add.container(mid.x, feetY).setAlpha(0);
    if (sheet) {
      sprite = new MonsterSprite(scene, 0, 0, bigScale, sheet);
      monster.add(sprite.image);
      sprite.play('stomp', { rate: STOMP_MS / Math.max(1, t.roarAt - t.appearAt) });
      const playing = sprite;
      const tick = (_time: number, delta: number): void => playing.update(delta);
      scene.events.on('update', tick);
      playing.image.once('destroy', () => scene.events.off('update', tick));
    } else {
      monster.add(makeCreatureArt(scene, o.data, o.kind, 10, stillSize / STILL_PER_RADIUS).setPosition(0, -stillSize * 0.47));
    }
    layer.add(monster);
    scene.tweens.add({ targets: monster, alpha: 1, duration: 250 });
    for (const eye of eyes) scene.tweens.add({ targets: eye, alpha: 0, duration: 250, delay: 150 });
  });

  at(t.roarAt, () => {
    audioBus.play('roar');
    sprite?.play('roar', { rate: o.first ? 0.75 : 1 });
    scene.cameras.main.shake(o.first ? 600 : 400, 0.008, true);
    const glow = scene.add.circle(mid.x, feetY - WORLD_H * BIG_BODY * 0.5, WORLD_H * 0.34, colorForKind(o.data, o.kind), 0.35).setScale(0.4);
    layer.addAt(glow, 1);
    scene.tweens.add({ targets: glow, scale: 1.5, alpha: 0, duration: t.shrinkAt - t.roarAt, ease: 'Quad.Out' });
    scene.tweens.add({ targets: scrim, alpha: LIFTED_ALPHA, duration: 350, ease: 'Sine.Out' });
    if (monster && !sprite) scene.tweens.add({ targets: monster, scaleX: 1.08, scaleY: 0.94, duration: 120, yoyo: true, repeat: 1 });
  });

  at(t.shrinkAt, () => {
    if (!monster) return;
    const duration = t.endMs - t.shrinkAt;
    const fit = sheet ? secretSpriteFit(o.cell.size, sheet.anchors.bodyHeight, sheet.anchors.bodyWidth, o.kind === o.data.secret.finale.id) : null;
    const scale = fit ? fit.scale / bigScale : (o.pieceRadius * STILL_PER_RADIUS) / stillSize;
    const y = fit ? o.cell.y + fit.feetY : o.cell.y + stillSize * 0.47 * scale;
    scene.tweens.add({ targets: monster, x: o.cell.x, y, scale, duration, ease: 'Sine.InOut' });
    scene.tweens.add({ targets: scrim, alpha: 0, duration });
  });

  at(t.endMs, () => o.onDone());
}
