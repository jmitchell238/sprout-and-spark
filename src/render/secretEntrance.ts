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
import { colorForKind, makeCreatureArt } from './draw';
import { entranceTimeline } from './entranceTimeline';
import { WORLD_H } from './feel';
import { growStill, MegaArt, stillBox } from './megaArt';
import { EYES, megaFit, megaScale } from './megaLook';

export { entranceTimeline } from './entranceTimeline';

/** How tall the monster stands in the middle of the screen, and where his feet are (shares of the world height). */
const BIG_BODY = 0.6;
const BIG_FEET = 0.82;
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
  /** His Mega level (a Prism keeps the higher one of his two forms). */
  mega: number;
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

/** A dark scrim over everything; a tap on it calls `onSkip`. */
export function makeScrim(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, onSkip: () => void, darkMs: number): Phaser.GameObjects.Rectangle {
  const w = scene.scale.width;
  const scrim = scene.add.rectangle(w / 2, WORLD_H / 2, w + OVERSCAN * 2, WORLD_H + OVERSCAN * 2, DARK, 1).setAlpha(0).setInteractive();
  scrim.on('pointerdown', () => onSkip());
  layer.add(scrim);
  scene.tweens.add({ targets: scrim, alpha: DARK_ALPHA, duration: darkMs, ease: 'Sine.In' });
  return scrim;
}

export interface BigGiant {
  /** Stands at his feet, so one tween can carry him to his cell. */
  holder: Phaser.GameObjects.Container;
  sprite: MonsterSprite | null;
  art: MegaArt;
  /** Sends him down into a cell, ending at the size and place he has on the board. */
  shrinkTo(cell: { x: number; y: number; size: number }, pieceRadius: number, duration: number): void;
}

/** The giant, very large in the middle of the screen with all the looks of his Mega level. Clearing `layer` removes him. */
export function makeBigGiant(scene: Phaser.Scene, data: GameData, layer: Phaser.GameObjects.Container, kind: string, mega: number): BigGiant {
  const { max } = data.secret.mega;
  const def = ART_ENABLED ? monsterDef(kind) : null;
  const sheet = def && scene.textures.exists(def.key) ? def : null;
  const bigScale = sheet ? (WORLD_H * BIG_BODY) / sheet.anchors.bodyHeight : 1;
  const stillRadius = (WORLD_H * BIG_BODY) / 2.6;
  const holder = scene.add.container(scene.scale.width / 2, WORLD_H * BIG_FEET);
  const color = colorForKind(data, kind);
  let sprite: MonsterSprite | null = null;
  let art: MegaArt;
  if (sheet) {
    sprite = new MonsterSprite(scene, 0, 0, bigScale, sheet);
    art = new MegaArt(scene, { kind, mega, color, sprite });
    holder.add([art.back, sprite.image, art.front]);
    const playing = sprite;
    const tick = (_time: number, delta: number): void => {
      playing.update(delta);
      art.update(delta);
    };
    scene.events.on('update', tick);
    playing.image.once('destroy', () => scene.events.off('update', tick));
  } else {
    const box = stillBox(scene, kind, data.secret.level, stillRadius, 1);
    const picture = makeCreatureArt(scene, data, kind, data.secret.level, stillRadius).setPosition(0, -box.feet);
    art = new MegaArt(scene, { kind, mega, color, sprite: null, still: { ...box, centerY: -box.feet } });
    holder.add([art.back, picture, art.front]);
  }
  layer.add(holder);
  return {
    holder,
    sprite,
    art,
    shrinkTo(cell, pieceRadius, duration): void {
      let scale: number;
      let y: number;
      if (sheet) {
        const fit = megaFit(cell.size, sheet.anchors.bodyHeight, sheet.anchors.bodyWidth, kind === data.secret.finale.id, mega, max);
        scale = fit.scale / bigScale;
        y = cell.y + fit.feetY;
      } else {
        const k = megaScale(mega, max);
        const small = stillBox(scene, kind, data.secret.level, pieceRadius, 1);
        scale = (pieceRadius * k) / stillRadius;
        y = cell.y + small.feet;
      }
      scene.tweens.add({ targets: holder, x: cell.x, y, scale, duration, ease: 'Sine.InOut' });
    },
  };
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

  const scrim = makeScrim(scene, layer, o.onSkip, t.darkMs);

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

  let giant: BigGiant | null = null;
  at(t.appearAt, () => {
    giant = makeBigGiant(scene, o.data, layer, o.kind, o.mega);
    giant.holder.setAlpha(0);
    giant.sprite?.play('stomp', { rate: STOMP_MS / Math.max(1, t.roarAt - t.appearAt) });
    scene.tweens.add({ targets: giant.holder, alpha: 1, duration: 250 });
    for (const eye of eyes) scene.tweens.add({ targets: eye, alpha: 0, duration: 250, delay: 150 });
  });

  at(t.roarAt, () => {
    audioBus.play('roar');
    giant?.sprite?.play('roar', { rate: o.first ? 0.75 : 1 });
    scene.cameras.main.shake(o.first ? 600 : 400, 0.008, true);
    const glow = scene.add.circle(mid.x, feetY - WORLD_H * BIG_BODY * 0.5, WORLD_H * 0.34, colorForKind(o.data, o.kind), 0.35).setScale(0.4);
    layer.addAt(glow, 1);
    scene.tweens.add({ targets: glow, scale: 1.5, alpha: 0, duration: t.shrinkAt - t.roarAt, ease: 'Quad.Out' });
    scene.tweens.add({ targets: scrim, alpha: LIFTED_ALPHA, duration: 350, ease: 'Sine.Out' });
    if (giant && !giant.sprite) scene.tweens.add({ targets: giant.holder, scaleX: 1.08, scaleY: 0.94, duration: 120, yoyo: true, repeat: 1 });
  });

  at(t.shrinkAt, () => {
    if (!giant) return;
    const duration = t.endMs - t.shrinkAt;
    giant.shrinkTo(o.cell, o.pieceRadius, duration);
    scene.tweens.add({ targets: scrim, alpha: 0, duration });
  });

  at(t.endMs, () => o.onDone());
}
