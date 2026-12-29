/** The Big Hatch's pictures: the rainbow egg, its cracks and the baby giants. */
import type Phaser from 'phaser';
import type { FullContent } from '../data/schema';
import { creatureTexture, makeUiImage } from './art';
import type { Rect } from './feel';

export const RAINBOW_W = 242;
export const RAINBOW_H = 320;
/** A baby giant's height on the board at the most. */
export const BUDDY_H = 170;

/** More baby giants than this may stand in two rows, where that makes them bigger. */
export const BUDDY_ROW = 5;
/** A baby giant's height at the most when there are two rows. */
const BUDDY_ROWS_H = 110;
/** Where the area is too low or narrow for this height, the babies overlap a little instead. */
const BUDDY_MIN_H = 70;

/** Where baby giant `i` of `n` stands: in one row across `room` (the layout's `babies`), or two (the back one first), as big as fits. */
export function buddySpot(i: number, n: number, room: Rect): { x: number; y: number; h: number } {
  const oneRow = Math.min(BUDDY_H, room.h, room.w / n);
  const twoRows = Math.min(BUDDY_ROWS_H, Math.max(room.h / 2, Math.min(BUDDY_MIN_H, room.h / 1.8)), Math.max(room.w / Math.ceil(n / 2), BUDDY_MIN_H));
  const rows = n > BUDDY_ROW && twoRows > oneRow ? 2 : 1;
  const back = rows === 2 ? Math.floor(n / 2) : 0;
  const front = i >= back;
  const inRow = front ? n - back : back;
  const h = rows === 2 ? twoRows : oneRow;
  // A full row of many babies closes up, so both ends stay inside the room.
  const step = Math.min(room.w / (n - back), h * 1.1, n - back > 1 ? (room.w - h) / (n - back - 1) : room.w);
  return { x: room.x + ((front ? i - back : i) - (inRow - 1) / 2) * step, y: room.y + room.h / 2 - (front ? 0 : Math.min(h, room.h - h)), h };
}

/** RAINBOW_H tall around (0, 0); drawn in code when there is no art. */
export function makeRainbowEgg(scene: Phaser.Scene): Phaser.GameObjects.GameObject {
  const image = makeUiImage(scene, 'egg_rainbow', RAINBOW_W, RAINBOW_H);
  if (image) return image;
  const g = scene.add.graphics();
  g.fillStyle(0xba68c8).fillEllipse(0, 0, RAINBOW_W, RAINBOW_H);
  [0xff5c5c, 0xffdd46, 0x6ed66e, 0x4ab2ff].forEach((color, i) => g.fillStyle(color).fillRect(-RAINBOW_W * 0.36, -90 + i * 46, RAINBOW_W * 0.72, 46));
  g.lineStyle(8, 0x5c3a28).strokeEllipse(0, 0, RAINBOW_W, RAINBOW_H);
  return g;
}

/** Cracks spread from the middle; `p` is how far, 0 to 1. Points are shares of the egg's half width and half height. */
const CRACKS: readonly (readonly [number, number])[][] = [
  [[0, -0.1], [0.16, -0.24], [0.08, -0.42], [0.28, -0.58], [0.2, -0.78]],
  [[0, -0.1], [0.24, 0.02], [0.4, -0.12], [0.62, 0.04], [0.84, -0.04]],
  [[0, -0.1], [-0.2, 0.06], [-0.34, -0.08], [-0.58, 0.1], [-0.82, 0]],
  [[0, -0.1], [-0.08, 0.2], [0.12, 0.38], [-0.04, 0.6], [0.1, 0.8]],
  [[-0.2, 0.06], [-0.3, 0.32], [-0.5, 0.42]],
  [[0.16, -0.24], [0.4, -0.38], [0.52, -0.56]],
];

export function drawCracks(g: Phaser.GameObjects.Graphics, w: number, h: number, p: number): void {
  g.clear();
  if (p <= 0) return;
  for (const [width, color] of [[Math.max(5, w * 0.03), 0x4e342e], [Math.max(2, w * 0.011), 0xfffde7]] as const) {
    g.lineStyle(width, color);
    CRACKS.forEach((crack, n) => {
      // The side cracks start later.
      const own = Math.max(0, n < 4 ? p : (p - 0.5) * 2) * (crack.length - 1);
      g.beginPath();
      g.moveTo((crack[0]![0] * w) / 2, (crack[0]![1] * h) / 2);
      for (let i = 1; i < crack.length && own > i - 1; i++) {
        const t = Math.min(1, own - (i - 1));
        const [a, b] = [crack[i - 1]!, crack[i]!];
        g.lineTo(((a[0] + (b[0] - a[0]) * t) * w) / 2, ((a[1] + (b[1] - a[1]) * t) * h) / 2);
      }
      g.strokePath();
    });
  }
}

/** A baby giant standing on (0, 0), `h` tall: the giant's picture, small. */
export function makeBuddy(scene: Phaser.Scene, content: FullContent, kind: string, h: number): Phaser.GameObjects.Container {
  const tex = creatureTexture(kind, content.secret.level, scene);
  if (tex) return scene.add.container(0, 0, [scene.add.image(0, 0, tex).setOrigin(0.5, 0.95).setDisplaySize(h, h)]);
  const form = content.secret.forms.find((f) => f.id === kind);
  return scene.add.container(0, 0, [scene.add.circle(0, -h / 2, h / 2, form ? parseInt(form.color.slice(1), 16) : 0xd32f2f).setStrokeStyle(6, 0x5c3a28)]);
}
