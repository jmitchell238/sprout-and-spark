import Phaser from 'phaser';
import type { ProjectileStyle } from './feel';

/**
 * Drawn-in-code projectiles for the fight (no art files). `d` is the projectile's diameter in world units. Shapes that
 * travel point along +x, so the caller turns them to face the way they fly; `spin` marks the ones that tumble instead.
 */
export interface Projectile {
  obj: Phaser.GameObjects.Container;
  /** Turn the whole thing to face its direction of travel. */
  faces: boolean;
  /** Radians per second the body tumbles (0 for none). */
  spin: number;
}

function poly(r: number, n: number, jitter: number, seed: number): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 - jitter * (0.5 + 0.5 * Math.sin(seed + i * 2.3));
    pts.push(new Phaser.Math.Vector2(Math.cos(a) * r * k, Math.sin(a) * r * k));
  }
  return pts;
}

export function makeProjectile(scene: Phaser.Scene, style: ProjectileStyle, d: number): Projectile {
  const r = d / 2;
  const g = scene.add.graphics();
  let faces = false;
  let spin = 0;
  switch (style.shape) {
    case 'fireball':
      faces = true;
      g.fillStyle(style.color, 0.35).fillCircle(0, 0, r * 1.35);
      g.fillStyle(style.color).fillTriangle(-r * 2.2, 0, -r * 0.2, -r * 0.85, -r * 0.2, r * 0.85);
      g.fillStyle(0xffa726).fillCircle(0, 0, r * 0.85);
      g.fillStyle(style.accent).fillCircle(r * 0.1, 0, r * 0.52);
      g.fillStyle(0xffffff).fillCircle(r * 0.22, 0, r * 0.22);
      break;
    case 'waterball':
      faces = true;
      g.fillStyle(style.color, 0.3).fillCircle(0, 0, r * 1.3);
      g.fillStyle(style.color).fillTriangle(-r * 1.9, 0, -r * 0.3, -r * 0.8, -r * 0.3, r * 0.8);
      g.fillStyle(style.color).fillCircle(0, 0, r * 0.88);
      g.lineStyle(Math.max(3, r * 0.1), 0x0277bd).strokeCircle(0, 0, r * 0.88);
      g.fillStyle(style.accent).fillCircle(r * 0.25, -r * 0.3, r * 0.26);
      break;
    case 'shard': {
      faces = true;
      // A pointed ice crystal, with two little ones beside it.
      const crystal = [[r * 1.3, 0], [r * 0.35, -r * 0.6], [-r * 0.9, -r * 0.4], [-r * 1.3, 0], [-r * 0.9, r * 0.4], [r * 0.35, r * 0.6]].map(([x, y]) => new Phaser.Math.Vector2(x!, y!));
      g.fillStyle(style.color).fillPoints(crystal, true);
      g.lineStyle(Math.max(3, r * 0.1), style.edge ?? 0x0277bd).strokePoints(crystal, true);
      g.fillStyle(style.accent).fillTriangle(r * 1.15, 0, -r * 0.8, -r * 0.28, -r * 0.8, 0);
      for (const side of [-1, 1]) g.fillStyle(style.accent).fillTriangle(-r * 0.6, side * r * 0.45, -r * 1.7, side * r * 0.75, -r * 0.9, side * r * 0.2);
      break;
    }
    case 'moon': {
      spin = 5;
      // A crescent: round the outside, back along a smaller curve.
      const arc = (rad: number, dx: number, from: number, to: number): Phaser.Math.Vector2[] =>
        Array.from({ length: 17 }, (_, i) => from + ((to - from) * i) / 16).map((a) => new Phaser.Math.Vector2(dx + Math.cos(a) * rad, Math.sin(a) * rad));
      const crescent = [...arc(r * 1.1, 0, 0.75, Math.PI * 2 - 0.75), ...arc(r * 0.86, r * 0.42, Math.PI * 2 - 1.05, 1.05)];
      g.fillStyle(style.color).fillPoints(crescent, true);
      g.lineStyle(Math.max(3, r * 0.1), style.edge ?? 0x0277bd).strokePoints(crescent, true);
      g.fillStyle(style.accent).fillCircle(-r * 0.75, -r * 0.2, r * 0.13).fillCircle(-r * 0.62, r * 0.3, r * 0.09);
      break;
    }
    case 'bone': {
      spin = 7;
      const knobs = [[-0.95, -0.28], [-0.95, 0.28], [0.95, -0.28], [0.95, 0.28]] as const;
      const line = Math.max(3, r * 0.1);
      // The outline first, a little bigger, then the bone.
      for (const [tint, grow] of [[style.edge ?? 0x0277bd, line], [style.color, 0]] as const) {
        g.fillStyle(tint).fillRect(-r * 0.95, -r * 0.22 - grow, r * 1.9, r * 0.44 + grow * 2);
        for (const [x, y] of knobs) g.fillCircle(x * r, y * r, r * 0.34 + grow);
      }
      break;
    }
    case 'snowball':
      spin = 5;
      g.fillStyle(style.color).fillCircle(0, 0, r * 0.95);
      g.fillStyle(0xcfe4f2).fillCircle(r * 0.22, r * 0.25, r * 0.55);
      g.fillStyle(style.color).fillCircle(-r * 0.08, -r * 0.08, r * 0.6);
      g.lineStyle(Math.max(3, r * 0.1), 0x5b7f99).strokeCircle(0, 0, r * 0.95);
      for (const [x, y, k] of [[-0.5, 0.45, 0.22], [0.55, -0.4, 0.17]] as const) g.fillStyle(style.accent).fillCircle(x * r, y * r, k * r);
      break;
    case 'rock': {
      spin = 5;
      const pts = poly(r * 0.95, 8, 0.28, 1);
      g.fillStyle(style.color).fillPoints(pts, true);
      g.lineStyle(Math.max(3, r * 0.1), 0x4e342e).strokePoints(pts, true);
      g.fillStyle(0xa1887f).fillCircle(-r * 0.25, -r * 0.25, r * 0.28);
      g.fillStyle(0x6d4c41).fillCircle(r * 0.3, r * 0.25, r * 0.2);
      break;
    }
    case 'gust': {
      spin = 9;
      g.fillStyle(style.accent, 0.3).fillCircle(0, 0, r * 1.1);
      for (const off of [0, Math.PI]) {
        g.lineStyle(Math.max(5, r * 0.28), 0xffffff, 0.95);
        g.beginPath();
        for (let i = 0; i <= 28; i++) {
          const a = off + i * 0.32;
          const rad = r * (0.12 + (i / 28) * 0.9);
          if (i === 0) g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        g.strokePath();
      }
      g.lineStyle(Math.max(2, r * 0.1), style.accent, 0.9).strokeCircle(0, 0, r * 0.95);
      break;
    }
    case 'puff':
      g.fillStyle(style.accent, 0.8);
      for (const [x, y, k] of [[-0.45, 0.2, 0.6], [0.45, 0.2, 0.6], [0, -0.3, 0.7], [0, 0.35, 0.65]] as const) g.fillCircle(x * r, y * r, k * r);
      g.fillStyle(style.color);
      for (const [x, y, k] of [[-0.45, 0.1, 0.55], [0.45, 0.1, 0.55], [0, -0.4, 0.65], [0, 0.25, 0.6]] as const) g.fillCircle(x * r, y * r, k * r);
      break;
    case 'lava': {
      spin = 4;
      g.fillStyle(style.color, 0.4).fillCircle(0, 0, r * 1.35);
      const pts = poly(r * 0.95, 8, 0.25, 4);
      g.fillStyle(0xb71c1c).fillPoints(pts, true);
      g.lineStyle(Math.max(3, r * 0.1), 0x4e1a0a).strokePoints(pts, true);
      g.fillStyle(style.color).fillCircle(-r * 0.1, 0, r * 0.55);
      g.fillStyle(style.accent).fillCircle(-r * 0.1, 0, r * 0.3);
      break;
    }
    case 'mud':
      g.fillStyle(style.color).fillCircle(0, 0, r * 0.85);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        g.fillCircle(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.3);
      }
      g.lineStyle(Math.max(3, r * 0.08), style.accent).strokeCircle(0, 0, r * 0.85);
      g.fillStyle(0x8d6e63).fillCircle(-r * 0.3, -r * 0.3, r * 0.22);
      break;
    case 'cloud':
      g.fillStyle(style.color);
      for (const [x, y, k] of [[-0.55, -0.1, 0.5], [0, -0.35, 0.65], [0.55, -0.1, 0.5], [0, 0, 0.7]] as const) g.fillCircle(x * r, y * r, k * r);
      g.lineStyle(Math.max(3, r * 0.08), 0x607d8b).strokeCircle(0, -0.35 * r, 0.65 * r);
      g.fillStyle(style.accent);
      for (const x of [-0.5, 0, 0.5]) g.fillTriangle(x * r - r * 0.1, r * 0.55, x * r + r * 0.1, r * 0.55, x * r, r * 1.0);
      break;
    case 'dust':
      spin = 3;
      g.fillStyle(style.accent, 0.55).fillCircle(0, 0, r * 1.15);
      g.fillStyle(style.color).fillCircle(0, 0, r * 0.8);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.fillStyle(style.accent, 0.8).fillCircle(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.28);
      }
      break;
    default: {
      spin = 6;
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const k = i % 2 ? 0.45 : 1;
        pts.push(new Phaser.Math.Vector2(Math.cos(a) * r * k, Math.sin(a) * r * k));
      }
      g.fillStyle(style.accent).fillPoints(pts, true);
      g.lineStyle(3, 0xffffff).strokePoints(pts, true);
    }
  }
  const obj = scene.add.container(0, 0, [g]);
  return { obj, faces, spin };
}

/** A zig-zag lightning line from (x1,y1) to (x2,y2): a wide glow under a bright core. */
export function makeBolt(scene: Phaser.Scene, style: ProjectileStyle, x1: number, y1: number, x2: number, y2: number, width: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const segs = Math.max(5, Math.round(len / 70));
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  for (let i = 1; i < segs; i++) {
    const off = (i % 2 ? 1 : -1) * width * (0.5 + Math.random() * 0.8); // looks only; not part of the sim
    pts.push({ x: x1 + (dx * i) / segs + nx * off, y: y1 + (dy * i) / segs + ny * off });
  }
  pts.push({ x: x2, y: y2 });
  for (const [w, color, a] of [[width * 0.9, style.color, 0.35], [width * 0.4, style.color, 1], [width * 0.16, 0xffffff, 1]] as const) {
    g.lineStyle(w, color, a);
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.strokePath();
  }
  return g;
}

/** One little trail or impact bit for a style (circle, leaf, streak...). `size` is roughly its width. */
export function makeBit(scene: Phaser.Scene, style: ProjectileStyle, x: number, y: number, size: number, i: number): Phaser.GameObjects.Shape {
  const odd = i % 2 === 1;
  switch (style.trail) {
    case 'ember':
      return scene.add.circle(x, y, size * (odd ? 0.4 : 0.55), odd ? 0xff7043 : 0xffca28);
    case 'drop':
      return scene.add.circle(x, y, size * (odd ? 0.4 : 0.55), 0x4fc3f7).setStrokeStyle(2, 0x0277bd);
    case 'leaf':
      return odd ? scene.add.ellipse(x, y, size * 0.9, size * 0.5, 0x66bb6a).setStrokeStyle(2, 0x2e7d32).setAngle(i * 47) : scene.add.rectangle(x, y, size * 0.6, size * 0.5, 0x8d6e63).setAngle(i * 31);
    case 'streak':
      return scene.add.rectangle(x, y, size * 1.6, Math.max(3, size * 0.16), odd ? 0xffffff : 0x90caf9).setAngle(i * 23);
    case 'smoke':
      return scene.add.circle(x, y, size * 0.7, 0xffffff, 0.75);
    case 'spark':
      return scene.add.star(x, y, 4, size * 0.15, size * 0.5, odd ? 0xffeb3b : 0xffffff);
    case 'snow':
      return scene.add.star(x, y, 6, size * (odd ? 0.16 : 0.22), size * (odd ? 0.4 : 0.55), odd ? 0xffffff : 0xe1f5fe).setStrokeStyle(2, 0x4a90b8);
    case 'gem':
      return scene.add.star(x, y, 4, size * 0.22, size * (odd ? 0.4 : 0.55), odd ? 0xffffff : style.color).setStrokeStyle(2, 0x6a1b9a);
    case 'rain':
      return scene.add.ellipse(x, y, size * 0.3, size * 0.7, 0x4fc3f7);
    case 'dust':
      return scene.add.circle(x, y, size * 0.6, style.color, 0.7);
    default:
      return scene.add.star(x, y, 5, size * 0.2, size * 0.5, 0xfff59d);
  }
}

/** A secret monster's big glowing boulder, `d` across, in the form's colour. */
export function makeBoulder(scene: Phaser.Scene, color: number, d: number): Phaser.GameObjects.Container {
  const r = d / 2;
  const g = scene.add.graphics();
  g.fillStyle(color, 0.25).fillCircle(0, 0, r * 1.6);
  g.fillStyle(color, 0.45).fillCircle(0, 0, r * 1.25);
  const pts = poly(r, 10, 0.22, 2);
  g.fillStyle(0x3e2723).fillPoints(pts, true);
  g.lineStyle(Math.max(4, r * 0.14), color).strokePoints(pts, true);
  g.fillStyle(color).fillPoints(poly(r * 0.6, 7, 0.3, 5), true);
  g.fillStyle(0xffffff, 0.9).fillCircle(-r * 0.12, -r * 0.12, r * 0.24);
  return scene.add.container(0, 0, [g]);
}
