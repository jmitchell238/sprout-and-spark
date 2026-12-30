/**
 * What comes out of the ground under each target when a secret monster's boulder bursts. Simple shapes drawn in code,
 * one look per form, in the form's colour. Everything goes into `layer` and destroys itself, so clearing the layer (or
 * leaving the scene) is all the cleaning up there is.
 */
import Phaser from 'phaser';
import type { EruptionStyle, ProjectileStyle } from './feel';
import { makeBolt } from './projectiles';

/** How long an eruption lasts unless a shorter life is asked for. */
export const ERUPTION_MS = 620;

/** `x`,`y` is the ground under the target; `size` is the fight's slot width. */
/** The crystals that burst out of the ground: four tints (null: the giant's own colour) and the outline. */
const SHARDS: Record<'crystals' | 'gems' | 'moons' | 'lavarocks' | 'starshards' | 'sparkbolts' | 'rockcandy' | 'moonstones' | 'sunbursts' | 'marsrocks' | 'gemshards', { tints: (number | null)[]; edge: number }> = {
  crystals: { tints: [null, 0xab47bc, 0x29b6f6, 0xffca28], edge: 0xffffff },
  gems: { tints: [null, 0xec6fd0, 0x7e57c2, 0xf3a6e6], edge: 0xffffff },
  moons: { tints: [0xffd54f, 0xffecb3, 0xffc107, 0xfff8e1], edge: 0x3949ab },
  lavarocks: { tints: [0x37322f, 0x4a423d, 0xff7043, 0x2b2624], edge: 0xff9800 },
  starshards: { tints: [0x4dd0e1, 0xe0f7fa, 0x80deea, 0xffd54f], edge: 0x5e35b1 },
  sparkbolts: { tints: [0x29b6f6, 0xe1f5fe, 0x4fc3f7, 0x0288d1], edge: 0x0d47a1 },
  rockcandy: { tints: [0xff4081, 0xffc1e3, 0xf06292, 0xffffff], edge: 0xad1457 },
  moonstones: { tints: [0x2979ff, 0xcfd8dc, 0x82b1ff, 0xffffff], edge: 0x0d47a1 },
  sunbursts: { tints: [0xffab00, 0xfff59d, 0xff6d00, 0xffffff], edge: 0xbf360c },
  marsrocks: { tints: [0xbf360c, 0xff7043, 0x8d3b1f, 0xffab91], edge: 0x3e1206 },
  gemshards: { tints: [0x7e57c2, 0xffd54f, 0xab47bc, 0xffffff], edge: 0x311b92 },
};

export function makeEruption(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, style: EruptionStyle, color: number, x: number, y: number, size: number, lifeMs = ERUPTION_MS): void {
  const s = size;
  const root = scene.add.container(x, y);
  const growing = scene.add.container(0, 0);
  const g = scene.add.graphics();
  layer.add(root);

  // The cracked, glowing ground it comes out of.
  const pool = scene.add.ellipse(0, 0, s * 0.95, s * 0.28, color, 0.55).setStrokeStyle(Math.max(3, s * 0.025), 0xffffff, 0.8);
  root.add([pool, growing]);
  growing.add(g);

  /** A bit that flies up and out from the ground and fades. */
  const toss = (bit: Phaser.GameObjects.Shape, dx: number, dy: number): void => {
    root.add(bit);
    scene.tweens.add({ targets: bit, x: bit.x + dx, y: bit.y + dy, alpha: 0, duration: lifeMs * 0.8, ease: 'Quad.Out' });
  };

  switch (style) {
    case 'geyser':
      // A fat column of lava that breaks into a round, splashing head.
      g.fillStyle(color, 0.95).fillPoints([v(-0.3, 0), v(-0.14, -0.35), v(-0.16, -0.8), v(0.16, -0.8), v(0.14, -0.35), v(0.3, 0)].map((p) => p.scale(s)), true);
      for (const [dx, dy, r] of [[-0.22, -0.82, 0.16], [0.22, -0.86, 0.17], [0, -0.98, 0.22], [-0.34, -0.62, 0.09], [0.35, -0.66, 0.09]] as const) g.fillCircle(dx * s, dy * s, r * s);
      g.fillStyle(0xffa000).fillPoints([v(-0.15, 0), v(-0.07, -0.4), v(-0.08, -0.9), v(0.08, -0.9), v(0.07, -0.4), v(0.15, 0)].map((p) => p.scale(s)), true);
      for (const [dx, dy, r] of [[-0.13, -0.9, 0.09], [0.14, -0.94, 0.1], [0, -1.02, 0.13]] as const) g.fillCircle(dx * s, dy * s, r * s);
      g.fillStyle(0xffee58).fillEllipse(0, -s * 0.5, s * 0.08, s * 0.8).fillCircle(0, -s * 1.02, s * 0.07);
      for (let i = 0; i < 9; i++) toss(scene.add.circle(0, -s * 0.8, s * (i % 2 ? 0.05 : 0.08), i % 3 ? color : 0xffca28), (i - 4) * s * 0.13, -s * 0.45 + Math.abs(i - 4) * s * 0.14);
      break;
    case 'wave': {
      const crest = (w: number, h: number, fill: number): void => {
        const pts: Phaser.Math.Vector2[] = [v(-w, 0)];
        for (let i = 0; i <= 12; i++) pts.push(v(-w + (i / 12) * w * 2, -h * Math.sin((i / 12) * Math.PI) - (i % 2 ? h * 0.12 : 0)));
        pts.push(v(w, 0));
        g.fillStyle(fill, 0.92).fillPoints(pts.map((p) => p.scale(s)), true);
      };
      crest(0.58, 0.85, color);
      crest(0.42, 0.56, 0x64b5f6);
      crest(0.24, 0.3, 0xbbdefb);
      for (let i = 0; i < 7; i++) g.fillStyle(0xffffff).fillCircle((i - 3) * s * 0.11, -s * (0.85 - Math.abs(i - 3) * 0.14), s * 0.055);
      for (let i = 0; i < 8; i++) toss(scene.add.circle((i - 3.5) * s * 0.1, -s * 0.7, s * 0.04, 0xbbdefb).setStrokeStyle(2, color), (i - 3.5) * s * 0.12, -s * (i % 2 ? 0.45 : 0.25));
      break;
    }
    case 'lightning': {
      const zap: ProjectileStyle = { shape: 'bolt', color, accent: 0xffffff, trail: 'spark', burst: color };
      for (const [dx, top] of [[0, 1.6], [-0.3, 1.15], [0.3, 1.2]] as const) growing.add(makeBolt(scene, zap, dx * s * 1.4, -s * top, dx * s * 0.4, 0, s * 0.11));
      for (let i = 0; i < 8; i++) toss(scene.add.star(0, -s * 0.1, 4, s * 0.02, s * 0.09, i % 2 ? 0xffeb3b : 0xffffff), Math.cos((i / 8) * Math.PI * 2) * s * 0.55, Math.sin((i / 8) * Math.PI * 2) * s * 0.3 - s * 0.2);
      break;
    }
    case 'vines':
      for (const [dx, h, bend] of [[-0.34, 0.75, -0.14], [-0.1, 1.1, 0.12], [0.14, 0.9, -0.12], [0.36, 0.65, 0.14]] as const) {
        const pts: Phaser.Math.Vector2[] = [];
        for (let i = 0; i <= 12; i++) pts.push(v((dx + Math.sin((i / 12) * Math.PI * 2) * bend * (i / 12)) * s, (-h * i * s) / 12));
        g.lineStyle(s * 0.085, 0x33691e).strokePoints(pts);
        g.lineStyle(s * 0.045, color).strokePoints(pts);
        for (const i of [4, 8, 12]) {
          const p = pts[i]!;
          g.fillStyle(0x9ccc65).fillEllipse(p.x + (i % 8 ? 1 : -1) * s * 0.07, p.y, s * 0.15, s * 0.08);
        }
      }
      for (let i = 0; i < 7; i++) toss(scene.add.ellipse((i - 3) * s * 0.1, -s * 0.6, s * 0.11, s * 0.06, 0x8bc34a).setAngle(i * 47), (i - 3) * s * 0.14, -s * 0.35);
      break;
    case 'mist':
      for (const [dx, dy, r] of [[-0.3, -0.18, 0.24], [0.3, -0.2, 0.25], [0, -0.3, 0.32], [-0.18, -0.6, 0.25], [0.2, -0.68, 0.23], [0, -0.95, 0.2]] as const) {
        g.fillStyle(color, 0.7).fillCircle(dx * s, dy * s, r * s);
        g.fillStyle(0xffffff, 0.65).fillCircle(dx * s - r * s * 0.2, dy * s - r * s * 0.2, r * s * 0.6);
      }
      for (let i = 0; i < 6; i++) toss(scene.add.circle((i - 2.5) * s * 0.14, -s * 0.5, s * 0.12, 0xffffff, 0.7), (i - 2.5) * s * 0.14, -s * (i % 2 ? 0.7 : 0.45));
      break;
    case 'ice':
      // Leaning icicles burst up, with snow round their feet and snowflakes flying off.
      for (const [dx, h, w, tint] of [[-0.36, 0.6, 0.18, 0x4dd0e1], [0.36, 0.66, 0.18, 0x4dd0e1], [-0.18, 0.95, 0.2, color], [0.19, 0.85, 0.2, color], [0, 1.25, 0.24, 0x80deea]] as const) {
        g.fillStyle(tint, 0.95).fillPoints([v(dx - w / 2, 0), v(dx * 1.6, -h), v(dx + w / 2, 0)].map((p) => p.scale(s)), true);
        g.fillStyle(0xffffff, 0.75).fillPoints([v(dx - w * 0.3, 0), v(dx * 1.6, -h), v(dx - w * 0.02, 0)].map((p) => p.scale(s)), true);
      }
      for (const [dx, r] of [[-0.42, 0.13], [-0.2, 0.16], [0.04, 0.15], [0.26, 0.16], [0.45, 0.12]] as const) g.fillStyle(0xffffff).fillCircle(dx * s, -r * s * 0.35, r * s);
      for (let i = 0; i < 8; i++) toss(scene.add.star(0, -s * 0.7, 6, s * 0.025, s * 0.08, i % 2 ? 0xffffff : 0xb2ebf2), Math.cos((i / 8) * Math.PI * 2) * s * 0.6, Math.sin((i / 8) * Math.PI * 2) * s * 0.45);
      break;
    case 'gems':
    case 'moons':
    case 'lavarocks':
    case 'starshards':
    case 'sparkbolts':
    case 'rockcandy':
    case 'moonstones':
    case 'sunbursts':
    case 'marsrocks':
    case 'gemshards':
    case 'crystals': {
      const { tints, edge } = SHARDS[style];
      for (const [dx, h, w, k] of [[-0.34, 0.6, 0.13, 1], [0.34, 0.65, 0.13, 2], [-0.17, 0.9, 0.15, 3], [0.17, 0.8, 0.15, 1], [0, 1.2, 0.19, 0]] as const) {
        const shard = [v(dx - w / 2, 0), v(dx * 1.5 - w / 2, -h * 0.72), v(dx * 1.7, -h), v(dx * 1.5 + w / 2, -h * 0.72), v(dx + w / 2, 0)].map((p) => p.scale(s));
        g.fillStyle(tints[k] ?? color).fillPoints(shard, true);
        g.lineStyle(Math.max(2, s * 0.018), edge).strokePoints(shard, true);
        g.lineStyle(Math.max(2, s * 0.014), edge, 0.8).lineBetween(dx * s, 0, dx * 1.7 * s, -h * s);
      }
      for (let i = 0; i < 8; i++) toss(scene.add.star(0, -s * 0.7, 4, s * 0.02, s * 0.08, tints[i % 4] ?? color), Math.cos((i / 8) * Math.PI * 2) * s * 0.6, Math.sin((i / 8) * Math.PI * 2) * s * 0.45);
      break;
    }
  }

  growing.setScale(0.7, 0.1);
  scene.tweens.add({ targets: growing, scaleX: 1, scaleY: 1, duration: 130, ease: 'Back.Out' });
  pool.setScale(0.3);
  scene.tweens.add({ targets: pool, scale: 1.2, duration: lifeMs, ease: 'Quad.Out' });
  scene.tweens.add({ targets: root, alpha: 0, delay: lifeMs * 0.6, duration: lifeMs * 0.4 });
  scene.time.delayedCall(lifeMs + 20, () => {
    if (root.scene) root.destroy();
  });
}

function v(x: number, y: number): Phaser.Math.Vector2 {
  return new Phaser.Math.Vector2(x, y);
}
