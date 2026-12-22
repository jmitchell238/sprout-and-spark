/**
 * Everything a giant wears over (and under) his picture, drawn in code: the gold level badge, glowing eyes, blazing back
 * crystals, cracked glowing ground and the crown. One `MegaArt` owns it all for one giant. It makes no tween, timer or
 * listener of its own: the owner calls `update` every frame and `destroy` when the giant goes.
 */
import Phaser from 'phaser';
import type { MonsterSprite } from './anim/MonsterSprite';
import { uiTexture } from './art';
import { ART_SIZE_PER_RADIUS, CROWN_ASPECT, DECO, GOLD, GOLD_EDGE, hasCreatureArt, makeCrown, textStamp } from './draw';
import { levelScale } from './feel';
import { megaFeatures, megaPoints } from './megaLook';
import { css, disc as paintDisc, tryStamp } from './stamps';

/** A still picture's feet, head top and width, measured from its center. */
export interface StillBox {
  feet: number;
  top: number;
  width: number;
  /** Where the picture's center is in the overlay's parent (0 when left out). */
  centerY?: number;
}

/** A secret monster's still picture is this many times a level 10 creature (see draw.ts). */
const STILL_SECRET_SCALE = 1.35;
/** A still picture this wide has the same sizes of ground and crown as a sheet drawn at scale 1. */
const STILL_UNITS = 240;
const GLOW_KEY = 'mega-glow';
const SPARKS = 4;
const STAMP_UP_TO = 1.2;
/** The crystal glow breathes between these. It is added to the art, so more would bleach the painted facets. */
const CRYSTAL_LOW = 0.15;
const CRYSTAL_HIGH = 0.45;
/** How far down the crown picture the head meets it: the lower corners of the band dip into the head a little. */
const CROWN_SEAT = 0.93;
/** A still picture's crown, in the same units as `STILL_UNITS`. */
const STILL_CROWN = 80;
const BADGE_DEPTH = 500;
/** A creature being dragged is this deep or deeper (see BoardScene); its badge goes with it. */
const LIFTED_DEPTH = 1000;

/** The still picture of a giant drawn at `radius`, grown by `scale` around his feet. */
export function stillBox(scene: Phaser.Scene, kind: string, level: number, radius: number, scale: number): StillBox {
  const size = radius * ART_SIZE_PER_RADIUS * levelScale(10) * STILL_SECRET_SCALE;
  const painted = hasCreatureArt(scene, kind, level);
  const feet = painted ? size * 0.45 : radius;
  const height = painted ? size * 0.87 : radius * 2;
  return { feet, top: feet - height * scale, width: (painted ? size : radius * 2.4) * scale };
}

/** Grow a still picture (drawn centered at 0,`centerY`) by `scale` without moving its feet. */
export function growStill(art: Phaser.GameObjects.Container, box: StillBox, scale: number, centerY = 0): void {
  art.setScale(art.scaleX * scale, art.scaleY * scale);
  art.y = centerY + box.feet * (1 - scale);
}

/** The gold level badge, `d` across, centered at 0,0. */
export function makeMegaBadge(scene: Phaser.Scene, d: number, value: number): Phaser.GameObjects.Container {
  const style = { fontFamily: 'Arial, sans-serif', fontSize: `${Math.max(12, Math.round(d * 0.54))}px`, color: '#3e2723', fontStyle: 'bold' };
  const line = Math.max(3, d * 0.1);
  const s = textStamp(scene, `mega:${value}:${d.toFixed(1)}`, d + line + 2, String(value), style, (ctx) => {
    paintDisc(ctx, d / 2, css(GOLD), line, css(GOLD_EDGE));
    paintDisc(ctx, d * 0.37, css(0xffee58), Math.max(1, d * 0.04), css(0xfffde7));
  });
  if (s) return scene.add.container(0, 0, [scene.add.image(0, 0, s.key, s.frame).setName(DECO)]);
  const disc = scene.add.circle(0, 0, d / 2, GOLD).setStrokeStyle(Math.max(3, d * 0.1), GOLD_EDGE);
  const shine = scene.add.circle(0, 0, d * 0.37, 0xffee58).setStrokeStyle(Math.max(1, d * 0.04), 0xfffde7);
  const text = scene.add
    .text(0, 0, String(value), style)
    .setOrigin(0.5);
  return scene.add.container(0, 0, [disc, shine, text]);
}

function lighten(color: number, t: number): number {
  const mix = (shift: number): number => {
    const c = (color >> shift) & 255;
    return Math.round(c + (255 - c) * t) << shift;
  };
  return mix(16) | mix(8) | mix(0);
}

/** A soft round light, painted once in code. */
function glowDot(scene: Phaser.Scene, color: number, w: number, h: number = w): Phaser.GameObjects.Image {
  if (!scene.textures.exists(GLOW_KEY)) {
    const texture = scene.textures.createCanvas(GLOW_KEY, 64, 64)!;
    const ctx = texture.getContext();
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    texture.refresh();
  }
  return scene.add.image(0, 0, GLOW_KEY).setDisplaySize(w, h).setTint(color).setBlendMode(Phaser.BlendModes.ADD);
}

export interface MegaArtOptions {
  kind: string;
  mega: number;
  /** The giant's own colour. */
  color: number;
  /** His moving picture; null for a still picture, which then needs `still`. */
  sprite: MonsterSprite | null;
  still?: StillBox;
  /** A badge that follows `target` (a board piece), sitting at `dx`,`dy` from it, in `layer`. */
  badge?: { layer: Phaser.GameObjects.Container; target: Phaser.GameObjects.Container; value: number; d: number; dx: number; dy: number };
}

export class MegaArt {
  /** Goes behind the giant (the ground). */
  readonly back: Phaser.GameObjects.Container;
  /** Goes in front of him (eyes, crystals, crown). */
  readonly front: Phaser.GameObjects.Container;
  readonly badge: Phaser.GameObjects.Container | null = null;
  /** For the badge's pop. */
  badgePop = 1;
  /** The crown's height above his head (sheet pixels) and its visibility, for dropping it on. */
  crownLift = 0;
  crownAlpha = 1;

  private time = Math.random() * 4000;
  private readonly ground: Phaser.GameObjects.Image | null = null;
  private readonly eye: Phaser.GameObjects.Image[] = [];
  private readonly crystals: Phaser.GameObjects.Image | null = null;
  private readonly sparks: Phaser.GameObjects.Image[] = [];
  private readonly crown: Phaser.GameObjects.Container | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly o: MegaArtOptions,
  ) {
    this.back = scene.add.container(0, 0);
    this.front = scene.add.container(0, 0);
    const has = megaFeatures(o.mega);
    const light = lighten(o.color, 0.45);
    if (has.ground) {
      // The stamp is painted at sheet size; a giant drawn much bigger than that (the Mega moment) is drawn live.
      const shown = o.sprite ? o.sprite.image.scaleX : (o.still?.width ?? STILL_UNITS) / STILL_UNITS;
      this.back.add(crackedGround(scene, o.color, shown <= STAMP_UP_TO));
      this.ground = glowDot(scene, lighten(o.color, 0.2), 270, 80);
      this.back.add(this.ground);
    }
    const points = o.sprite ? megaPoints(o.kind, 'idle', 0) : null;
    if (o.sprite && has.crystals) {
      this.crystals = crystalGlow(scene, o.sprite);
      if (this.crystals) {
        this.front.add(this.crystals);
        for (let i = 0; i < SPARKS; i++) {
          const colors = points?.sparkColors ?? [o.color];
          const spark = glowDot(scene, colors[i % colors.length]!, 11);
          this.front.add(spark);
          this.sparks.push(spark);
        }
      }
    }
    if (o.sprite && has.eyes) {
      const color = points?.eyeColor ?? o.color;
      // A small light the size of the painted eye, and a faint halo about twice that. The face stays readable.
      this.eye.push(glowDot(scene, color, 30, 24), glowDot(scene, color, 15, 12));
      this.front.add(this.eye);
    }
    if (has.crown) {
      this.crown = wornCrown(scene, points?.crown.w ?? STILL_CROWN);
      this.front.add(this.crown);
    }
    if (o.badge) {
      this.badge = makeMegaBadge(scene, o.badge.d, o.badge.value);
      this.badge.setDepth(BADGE_DEPTH);
      o.badge.layer.add(this.badge);
    }
    this.update(0);
  }

  update(deltaMs: number): void {
    this.time += deltaMs;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 230);
    this.followBadge();
    const sprite = this.o.sprite;
    if (!sprite) {
      this.placeStill(pulse);
      return;
    }
    const image = sprite.image;
    const dir = image.flipX ? -1 : 1;
    this.back.setPosition(image.x, image.y).setScale(image.scaleX);
    this.front.setPosition(image.x, image.y).setScale(image.scaleX);
    this.ground?.setAlpha(0.45 + 0.4 * pulse);
    const pose = sprite.pose;
    const at = megaPoints(this.o.kind, pose.action, pose.frame);
    if (!at) return;
    this.eye.forEach((glow, i) => glow.setPosition(at.eye.x * dir, at.eye.y).setAlpha(i ? 0.25 + 0.25 * pulse : 0.08 + 0.1 * pulse));
    if (this.crystals) {
      const breathe = 0.5 + 0.5 * Math.sin(this.time / 360);
      this.crystals
        .setFrame(`${pose.action}_${pose.frame}`, false, false)
        .setFlipX(image.flipX)
        .setAlpha(CRYSTAL_LOW + (CRYSTAL_HIGH - CRYSTAL_LOW) * breathe);
    }
    this.sparks.forEach((spark, i) => {
      const from = at.sparks[i]!;
      const t = (this.time / 1300 + i / SPARKS) % 1;
      spark.setPosition((from.x + Math.sin(t * 6 + i) * 5) * dir, from.y - t * 34).setAlpha(0.85 * Math.sin(Math.PI * t));
    });
    this.placeCrown(at.crown.x * dir, at.crown.y, at.crown.angle, dir);
  }

  private placeStill(pulse: number): void {
    const still = this.o.still;
    if (!still) return;
    const k = still.width / STILL_UNITS;
    const feet = (still.centerY ?? 0) + still.feet;
    this.back.setPosition(0, feet).setScale(k);
    this.front.setPosition(0, feet).setScale(k);
    this.ground?.setAlpha(0.45 + 0.4 * pulse);
    this.placeCrown(0, (still.top - still.feet) / k + 12, 0, 1);
  }

  /** `x`,`y` is the middle of the crown's band; `dir` -1 mirrors it, tilt and all, for a giant facing left. */
  private placeCrown(x: number, y: number, angle: number, dir: number): void {
    this.crown
      ?.setPosition(x, y - this.crownLift)
      .setAngle(angle * dir)
      .setScale(dir, 1)
      .setAlpha(this.crownAlpha);
  }

  private followBadge(): void {
    const b = this.o.badge;
    const badge = this.badge;
    if (!b || !badge) return;
    const t = b.target;
    badge
      .setPosition(t.x + b.dx * t.scaleX, t.y + b.dy * t.scaleY)
      .setScale(t.scaleX * this.badgePop, t.scaleY * this.badgePop)
      .setAlpha(t.alpha);
    const depth = t.depth >= LIFTED_DEPTH ? t.depth + 1 : BADGE_DEPTH;
    if (badge.depth !== depth) {
      badge.setDepth(depth);
      if (depth > BADGE_DEPTH) b.layer.bringToTop(badge);
      else b.layer.sort('depth');
    }
  }

  destroy(): void {
    this.back.destroy();
    this.front.destroy();
    this.badge?.destroy();
  }
}

/**
 * The giant's crystal glow layer, frame for frame with his sheet and added to it in the crystals' own colours, or null
 * when the file is missing. The layer is half size, so it is drawn twice as big.
 */
function crystalGlow(scene: Phaser.Scene, sprite: MonsterSprite): Phaser.GameObjects.Image | null {
  const def = sprite.sheet;
  const key = `${def.key}_glow`;
  if (!scene.textures.exists(key)) return null;
  const texture = scene.textures.get(key);
  if (!texture.has('idle_0')) {
    for (const name of scene.textures.get(def.key).getFrameNames()) {
      const f = scene.textures.getFrame(def.key, name);
      texture.add(name, 0, f.cutX / 2, f.cutY / 2, f.cutWidth / 2, f.cutHeight / 2);
    }
  }
  return scene.add.image(0, 0, key, 'idle_0').setOrigin(def.origin.x, def.origin.y).setScale(2).setBlendMode(Phaser.BlendModes.ADD);
}

/** A crown `w` wide whose 0,0 is where the head meets its band. */
export function wornCrown(scene: Phaser.Scene, w: number): Phaser.GameObjects.Container {
  const key = uiTexture('crown', scene);
  const picture = key
    ? scene.add.image(0, 0, key).setOrigin(0.5, CROWN_SEAT).setDisplaySize(w, w * CROWN_ASPECT)
    : // makeCrown draws above a circle of its radius: its lower edge is 0.97 radius above its own origin.
      makeCrown(scene, w / 1.12).setPosition(0, (w / 1.12) * 0.97);
  return scene.add.container(0, 0, [picture]);
}

/** A dark patch with glowing cracks running out from under the feet (0,0), in the giant's colour. */
function crackedGround(scene: Phaser.Scene, color: number, stamped: boolean): Phaser.GameObjects.Graphics | Phaser.GameObjects.Image {
  const cracks: Phaser.Math.Vector2[][] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.3;
    const reach = i % 2 ? 1 : 0.8;
    cracks.push(
      [0.12, 0.45, 0.72, 1].map((r, n) => {
        const bend = a + (n % 2 ? 0.17 : -0.13);
        return new Phaser.Math.Vector2(Math.cos(bend) * 134 * r * reach, Math.sin(bend) * 36 * r * reach);
      }),
    );
  }
  const strokes = [[7, color], [2.5, lighten(color, 0.7)]] as const;
  const s = !stamped
    ? null
    : tryStamp(scene, `cracks:${color}`, 280, 84, (ctx) => {
        ctx.beginPath();
        ctx.ellipse(0, 0, 116, 29, 0, 0, Math.PI * 2);
        ctx.fillStyle = css(0x1b0f0a, 0.5);
        ctx.fill();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const [width, tint] of strokes) {
          ctx.lineWidth = width;
          ctx.strokeStyle = css(tint);
          for (const crack of cracks) {
            ctx.beginPath();
            for (const p of crack) ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
        }
      });
  if (s) return scene.add.image(0, 0, s.key, s.frame).setName(DECO);
  const g = scene.add.graphics();
  g.fillStyle(0x1b0f0a, 0.5).fillEllipse(0, 0, 232, 58);
  for (const [width, tint] of strokes) {
    g.lineStyle(width, tint, 1);
    for (const crack of cracks) g.strokePoints(crack);
  }
  return g;
}
