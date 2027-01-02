/**
 * Small shared pieces for the title and settings screens: the painted wooden disc button (ui/button.png, or a plain
 * disc when the picture is missing) and wordless icons drawn in code on top of it (house, gear, play, X, speaker, note,
 * faces, tick, slash). Icons are cream with a dark brown edge so they read on the wood.
 */
import Phaser from 'phaser';
import { makeUiImage } from './art';
import { INK } from './draw';
import type { Rect } from './feel';
import { audioBus } from '../audio/audio';

export const CREAM = 0xfff3d6;
export const WOOD_HOLE = 0x8d5a3b;
export const GREEN = 0x43a047;
export const RED = 0xe53935;

/** The disc picture is a little taller than wide (379 x 384). */
const DISC_ASPECT = 384 / 379;
/** The painted disc's wooden face is this share of its width, so icons are sized against it. */
const DISC_FACE = 0.62;

/** A wooden disc `size` across (the tap size), centred at 0,0. */
export function makeDisc(scene: Phaser.Scene, size: number): Phaser.GameObjects.GameObject {
  return makeUiImage(scene, 'button', size * 1.04, size * 1.04 * DISC_ASPECT) ?? scene.add.circle(0, 0, size * 0.48, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
}

/** Draws an icon about `r` big (radius) centred on 0,0. */
export type IconDraw = (g: Phaser.GameObjects.Graphics, r: number) => void;

function style(g: Phaser.GameObjects.Graphics, r: number, fill = CREAM): void {
  g.fillStyle(fill, 1);
  g.lineStyle(Math.max(4, r * 0.1), INK, 1);
}

export const drawHouse: IconDraw = (g, r) => {
  style(g, r);
  g.fillRect(-r * 0.62, -r * 0.05, r * 1.24, r * 0.95);
  g.strokeRect(-r * 0.62, -r * 0.05, r * 1.24, r * 0.95);
  g.fillTriangle(-r * 0.95, -r * 0.02, r * 0.95, -r * 0.02, 0, -r * 0.95);
  g.strokeTriangle(-r * 0.95, -r * 0.02, r * 0.95, -r * 0.02, 0, -r * 0.95);
  g.fillStyle(WOOD_HOLE, 1);
  g.fillRoundedRect(-r * 0.2, r * 0.3, r * 0.4, r * 0.6, 6);
};

export const drawGear: IconDraw = (g, r) => {
  style(g, r);
  const teeth = 8;
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const w = Math.PI / teeth / 2;
    const out = r;
    const inn = r * 0.76;
    for (const [da, rad] of [[-1.15 * w, inn], [-0.7 * w, out], [0.7 * w, out], [1.15 * w, inn]] as const) pts.push(new Phaser.Math.Vector2(Math.cos(a + da) * rad, Math.sin(a + da) * rad));
  }
  g.fillPoints(pts, true);
  g.strokePoints(pts, true);
  g.fillStyle(WOOD_HOLE, 1);
  g.fillCircle(0, 0, r * 0.32);
};

export const drawPlay: IconDraw = (g, r) => {
  style(g, r);
  g.fillTriangle(-r * 0.6, -r * 0.9, -r * 0.6, r * 0.9, r * 0.95, 0);
  g.strokeTriangle(-r * 0.6, -r * 0.9, -r * 0.6, r * 0.9, r * 0.95, 0);
};

/** An "i": more about the game (the credits). */
export const drawInfo: IconDraw = (g, r) => {
  g.fillStyle(INK, 1);
  g.fillCircle(0, -r * 0.55, r * 0.2);
  g.fillRoundedRect(-r * 0.18, -r * 0.22, r * 0.36, r * 0.9, r * 0.12);
};

export const drawCross: IconDraw = (g, r) => {
  g.lineStyle(r * 0.5, INK, 1);
  g.lineBetween(-r * 0.6, -r * 0.6, r * 0.6, r * 0.6);
  g.lineBetween(-r * 0.6, r * 0.6, r * 0.6, -r * 0.6);
  g.lineStyle(r * 0.3, CREAM, 1);
  g.lineBetween(-r * 0.6, -r * 0.6, r * 0.6, r * 0.6);
  g.lineBetween(-r * 0.6, r * 0.6, r * 0.6, -r * 0.6);
};

export const drawSpeaker: IconDraw = (g, r) => {
  style(g, r);
  g.fillRect(-r * 0.85, -r * 0.3, r * 0.5, r * 0.6);
  g.strokeRect(-r * 0.85, -r * 0.3, r * 0.5, r * 0.6);
  g.fillTriangle(-r * 0.35, -r * 0.3, -r * 0.35, r * 0.3, r * 0.2, r * 0.8);
  g.fillTriangle(-r * 0.35, -r * 0.3, r * 0.2, -r * 0.8, r * 0.2, r * 0.8);
  g.strokeTriangle(-r * 0.35, -r * 0.3, r * 0.2, -r * 0.8, r * 0.2, r * 0.8);
  g.lineStyle(Math.max(5, r * 0.14), CREAM, 1);
  g.beginPath();
  g.arc(r * 0.2, 0, r * 0.5, -0.8, 0.8, false);
  g.strokePath();
  g.beginPath();
  g.arc(r * 0.2, 0, r * 0.85, -0.75, 0.75, false);
  g.strokePath();
};

export const drawNote: IconDraw = (g, r) => {
  style(g, r);
  g.fillEllipse(-r * 0.35, r * 0.55, r * 0.85, r * 0.62);
  g.strokeEllipse(-r * 0.35, r * 0.55, r * 0.85, r * 0.62);
  g.fillRect(r * 0.0, -r * 0.85, r * 0.2, r * 1.45);
  g.strokeRect(r * 0.0, -r * 0.85, r * 0.2, r * 1.45);
  g.fillTriangle(r * 0.2, -r * 0.85, r * 0.9, -r * 0.35, r * 0.2, -r * 0.2);
  g.strokeTriangle(r * 0.2, -r * 0.85, r * 0.9, -r * 0.35, r * 0.2, -r * 0.2);
};

/** Four small round faces (the four element colours): "switch player". */
export const drawFaces: IconDraw = (g, r) => {
  const cols = [0xff7043, 0x42a5f5, 0x66bb6a, 0xeceff1];
  cols.forEach((c, i) => {
    const x = (i % 2 === 0 ? -1 : 1) * r * 0.46;
    const y = (i < 2 ? -1 : 1) * r * 0.46;
    g.fillStyle(c, 1);
    g.lineStyle(Math.max(3, r * 0.08), INK, 1);
    g.fillCircle(x, y, r * 0.42);
    g.strokeCircle(x, y, r * 0.42);
  });
};

/** A green disc with a white tick (on) drawn at 0,0, `r` radius. */
export const drawTickBadge: IconDraw = (g, r) => {
  g.fillStyle(GREEN, 1);
  g.lineStyle(Math.max(4, r * 0.14), 0xffffff, 1);
  g.fillCircle(0, 0, r);
  g.strokeCircle(0, 0, r);
  g.lineStyle(r * 0.28, 0xffffff, 1);
  g.beginPath();
  g.moveTo(-r * 0.5, 0);
  g.lineTo(-r * 0.12, r * 0.4);
  g.lineTo(r * 0.55, -r * 0.4);
  g.strokePath();
};

/** A red disc with a white diagonal slash (off). */
export const drawSlashBadge: IconDraw = (g, r) => {
  g.fillStyle(RED, 1);
  g.lineStyle(Math.max(4, r * 0.14), 0xffffff, 1);
  g.fillCircle(0, 0, r);
  g.strokeCircle(0, 0, r);
  g.lineStyle(r * 0.28, 0xffffff, 1);
  g.lineBetween(-r * 0.55, r * 0.55, r * 0.55, -r * 0.55);
};

/**
 * A round wooden button with an icon, centred on `rect` with `rect.w` as its tap size. Press squashes it a little, and
 * `onTap` runs a moment after (so the scene change never happens inside the input event).
 */
export function makeIconButton(scene: Phaser.Scene, rect: Rect, icon: IconDraw, onTap: () => void, iconShare = DISC_FACE * 0.55): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  icon(g, rect.w * iconShare);
  const box = scene.add.container(rect.x, rect.y, [makeDisc(scene, rect.w), g]);
  box.setSize(rect.w, rect.h);
  box.setInteractive({ useHandCursor: true });
  box.on('pointerdown', () => {
    scene.tweens.add({ targets: box, scale: 1.1, duration: 80, yoyo: true });
    scene.time.delayedCall(90, () => {
      audioBus.play('button');
      onTap();
    });
  });
  return box;
}
