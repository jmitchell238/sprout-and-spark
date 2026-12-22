/**
 * The moment a giant reaches the top Mega level for the first time: dark, he stands huge in the middle with all his Mega
 * looks, eight stars light one after another, the crown drops on, the biggest roar, then he shrinks into his cell.
 * Pictures only, like the secret entrance: everything goes into `layer`, so clearing it ends the moment at any time.
 */
import Phaser from 'phaser';
import type { GameData } from '../data/schema';
import { audioBus } from '../audio/audio';
import { colorForKind, GOLD, GOLD_EDGE, makeStar } from './draw';
import { WORLD_H } from './feel';
import { megaFinaleTimeline } from './megaLook';
import { makeBigGiant, makeScrim, type BigGiant } from './secretEntrance';

export interface FinaleOptions {
  data: GameData;
  layer: Phaser.GameObjects.Container;
  kind: string;
  mega: number;
  /** Center and side of the cell he goes back to. */
  cell: { x: number; y: number; size: number };
  pieceRadius: number;
  alive: () => boolean;
  onSkip: () => void;
  onDone: () => void;
}

const STARS_Y = 90;
const STAR_R = 46;
const STAR_PITCH = 120;

export function playMegaFinale(scene: Phaser.Scene, o: FinaleOptions): void {
  const t = megaFinaleTimeline();
  const { layer, alive } = o;
  const w = scene.scale.width;
  const at = (ms: number, fn: () => void): void => {
    scene.time.delayedCall(ms, () => {
      if (alive()) fn();
    });
  };
  const scrim = makeScrim(scene, layer, o.onSkip, t.darkMs);
  const color = colorForKind(o.data, o.kind);

  let giant: BigGiant | null = null;
  const stars: Phaser.GameObjects.Star[] = [];
  at(t.appearAt, () => {
    giant = makeBigGiant(scene, o.data, layer, o.kind, o.mega);
    giant.art.crownAlpha = 0;
    giant.art.crownLift = 260;
    giant.art.update(0);
    giant.holder.setAlpha(0);
    scene.tweens.add({ targets: giant.holder, alpha: 1, duration: 250 });
    audioBus.play('stomp');
    scene.cameras.main.shake(300, 0.012, true);
    t.stars.forEach((_, i) => {
      const star = makeStar(scene, STAR_R)
        .setPosition(w / 2 + (i - (t.stars.length - 1) / 2) * STAR_PITCH, STARS_Y)
        .setFillStyle(GOLD, 0.12)
        .setStrokeStyle(6, GOLD_EDGE);
      layer.add(star);
      stars.push(star);
    });
  });
  t.stars.forEach((ms, i) => {
    at(ms, () => {
      const star = stars[i];
      if (!star) return;
      star.setFillStyle(GOLD, 1);
      scene.tweens.add({ targets: star, scale: { from: 1.8, to: 1 }, angle: 72, duration: 220, ease: 'Back.Out' });
      audioBus.play('merge', i + 3);
    });
  });
  at(t.crownAt, () => {
    if (!giant) return;
    giant.art.crownAlpha = 1;
    scene.tweens.add({ targets: giant.art, crownLift: 0, duration: t.roarAt - t.crownAt - 40, ease: 'Bounce.Out' });
  });
  at(t.roarAt, () => {
    audioBus.play('megaRoar', o.data.secret.mega.max);
    giant?.sprite?.play('roar', { rate: 0.75 });
    scene.cameras.main.shake(t.shrinkAt - t.roarAt, 0.018, true);
    const light = scene.add.circle(w / 2, WORLD_H * 0.55, WORLD_H * 0.36, color, 0.5).setScale(0.3);
    layer.addAt(light, 1);
    scene.tweens.add({ targets: light, scale: 1.8, alpha: 0, duration: t.shrinkAt - t.roarAt, ease: 'Quad.Out' });
    scene.tweens.add({ targets: scrim, alpha: 0.45, duration: 350, ease: 'Sine.Out' });
    if (giant && !giant.sprite) scene.tweens.add({ targets: giant.holder, scaleX: 1.1, scaleY: 0.92, duration: 130, yoyo: true, repeat: 1 });
  });
  at(t.shrinkAt, () => {
    const duration = t.endMs - t.shrinkAt;
    giant?.shrinkTo(o.cell, o.pieceRadius, duration);
    scene.tweens.add({ targets: [scrim, ...stars], alpha: 0, duration });
  });
  at(t.endMs, () => o.onDone());
}
