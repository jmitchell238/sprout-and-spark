/**
 * Small placeholder pictures shared by the scenes (Phaser objects built from simple shapes). No game logic here.
 */
import Phaser from 'phaser';
import type { GameData } from '../data/schema';
import { creatureTexture, makeUiImage, propTexture, uiTexture } from './art';
import { levelScale, powerLook } from './feel';
import { animate, breathe } from './idle';
import { css, disc, stamp, stamped, tryStamp } from './stamps';

export const GOLD = 0xffd600;
export const GOLD_EDGE = 0xff8f00;
export const INK = 0x5d4037;
/** The sword art is drawn about this tall (world units) and scaled to fit its button. */
export const SWORD_ART = 240;

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

/** Color of an element, hybrid or secret monster id. */
export function colorForKind(data: GameData, kind: string): number {
  // Looked up in every world's content, so a creature from any world draws right.
  const element = data.full.elements.elements.find((e) => e.id === kind);
  if (element) return hex(element.color);
  const hybrid = data.full.creatures.hybrids.find((h) => h.id === kind);
  if (hybrid) return hex(hybrid.color);
  const secret = secretMonster(data, kind);
  return secret ? hex(secret.color) : 0x999999;
}

/** The secret monster (a form or the finale) with this id, if any. */
function secretMonster(data: GameData, kind: string): { color: string } | undefined {
  return [...data.full.secret.forms, data.full.secret.finale].find((m) => m.id === kind);
}

/** True for the four pure elements (hybrids and anything else are false). */
export function isElement(data: GameData, kind: string): boolean {
  return data.elements.elements.some((e) => e.id === kind);
}

/** The painted crown's height for its width. */
export const CROWN_ASPECT = 281 / 320;

/**
 * A gold crown sitting on top of a circle of `radius` (drawn at 0,0 = circle center): the painted picture, or a drawn
 * shape of the same width in the same place when the picture is missing.
 */
export function makeCrown(scene: Phaser.Scene, radius: number): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  const r = radius;
  const key = uiTexture('crown', scene);
  if (key) {
    const w = r * 1.12;
    // Named so a hit flash can leave it alone.
    return scene.add.image(0, -r * 0.97, key).setOrigin(0.5, 1).setDisplaySize(w, w * CROWN_ASPECT).setName('crown');
  }
  const pts = [
    [-0.7, 0.1],
    [-0.7, -0.55],
    [-0.35, -0.2],
    [0, -0.75],
    [0.35, -0.2],
    [0.7, -0.55],
    [0.7, 0.1],
  ].map(([x, y]) => new Phaser.Math.Vector2(x! * r * 0.8, y! * r * 0.8 - r * 1.05));
  const g = scene.add.graphics();
  g.fillStyle(GOLD, 1);
  g.lineStyle(Math.max(3, r * 0.08), GOLD_EDGE, 1);
  g.fillPoints(pts, true);
  g.strokePoints(pts, true);
  return g;
}

/** A placeholder creature: a colored circle with its level number; a boss gets a crown. `lucky` gives a gold ring. */
export function makeCreatureDot(scene: Phaser.Scene, data: GameData, kind: string, level: number, radius: number, boss = false, opts: { lucky?: boolean; labelPx?: number } = {}): Phaser.GameObjects.Container {
  const lucky = opts.lucky ?? false;
  const body = scene.add.circle(0, 0, radius, colorForKind(data, kind));
  body.setStrokeStyle(lucky ? 8 : Math.max(3, radius * 0.08), lucky ? GOLD : INK);
  const label = scene.add
    .text(0, 0, String(level), { fontFamily: 'Arial, sans-serif', fontSize: `${opts.labelPx ?? Math.max(16, Math.round(radius * 0.9))}px`, color: '#ffffff', stroke: '#5d4037', strokeThickness: opts.labelPx ? 6 : Math.max(3, radius * 0.18) })
    .setOrigin(0.5);
  const parts: Phaser.GameObjects.GameObject[] = [body, label];
  if (boss) parts.unshift(makeCrown(scene, radius));
  return scene.add.container(0, 0, parts);
}

/** The painted picture is drawn this many times the placeholder circle's radius across, so level growth stays visible. */
export const ART_SIZE_PER_RADIUS = 1.95;
/** A secret monster is drawn this many times the size of a normal level 10 creature. */
const SECRET_SCALE = 1.35;

/** True when a painted picture exists for this creature (so callers can size glows to the picture). */
export function hasCreatureArt(scene: Phaser.Scene, kind: string, level: number): boolean {
  return creatureTexture(kind, level, scene) !== null;
}

/**
 * One creature, the shared way for every scene. With a painted picture: the image (about 1.95 x radius across), a gold
 * ring when lucky, a crown for a boss, and a small level badge in the bottom-right corner. Without one: the placeholder
 * colored circle with the level inside. A secret monster is drawn bigger, with no level badge and no crown.
 */
export function makeCreatureArt(scene: Phaser.Scene, data: GameData, kind: string, level: number, radius: number, opts: { boss?: boolean; lucky?: boolean; champion?: boolean; labelPx?: number; plain?: boolean; badge?: boolean } = {}): Phaser.GameObjects.Container {
  const champion = opts.champion === true;
  const secret = secretMonster(data, kind) !== undefined;
  const tex = creatureTexture(kind, level, scene);
  if (!tex) return makeCreatureDot(scene, data, kind, level, radius, (opts.boss ?? false) || champion, { ...opts, lucky: (opts.lucky ?? false) || champion });
  const base = radius * ART_SIZE_PER_RADIUS;
  // `plain` (book pages, recipe icons) skips the size and power look by level.
  // A champion is drawn at the top level size, a little bigger, with a gold ring and a crown.
  // A secret monster is bigger again than a normal level 10.
  const size = opts.plain ? base : secret ? base * levelScale(10) * SECRET_SCALE : base * levelScale(champion ? 10 : level) * (champion ? 1.1 : 1);
  const look = opts.plain ? powerLook(0) : powerLook(level);
  const parts: Phaser.GameObjects.GameObject[] = [];
  if (look.glow) parts.push(pulsingDisc(scene, size * 0.52, colorForKind(data, kind), 0.4, { alpha: [0.22, 0.5], scale: [0.94, 1.1], duration: 900 }));
  if (opts.boss && !secret) parts.push(makeCrown(scene, radius * 0.75));
  if (champion) parts.push(pulsingDisc(scene, size * 0.56, GOLD, 0.35, { alpha: [0.2, 0.5], scale: [0.95, 1.08], duration: 800 }));
  if (opts.lucky || champion) parts.push(goldRing(scene, size / 2, Math.max(5, size * 0.04)));
  else if (look.ring) parts.push(goldRing(scene, size * 0.48, Math.max(4, size * 0.035)));
  parts.push(scene.add.image(0, 0, tex).setDisplaySize(size, size));
  if (look.sparkles > 0) {
    const orbit = scene.add.container(0, 0);
    for (let i = 0; i < look.sparkles; i++) {
      const a = (i / look.sparkles) * Math.PI * 2;
      orbit.add(sparkle(scene, size * 0.02, size * 0.05).setPosition(Math.cos(a) * size * 0.56, Math.sin(a) * size * 0.56));
    }
    animate(scene, orbit, (ms) => orbit.setAngle(((ms % 7000) / 7000) * 360));
    parts.push(orbit);
  }
  // `badge: false` leaves the number off (the shop paints its own, shared between its cards).
  if (secret || opts.badge === false) return scene.add.container(0, 0, parts);
  // The badge keeps today's size and corner (measured from the unscaled picture), so numbers stay readable at every level.
  const badgeD = base * 0.3 * look.badgeScale;
  const bx = base / 2 - (base * 0.3) / 2;
  parts.push(...levelBadge(scene, bx, badgeD, level));
  if (champion) parts.push(makeCrown(scene, size * 0.38));
  return scene.add.container(0, 0, parts);
}

/** The name of stamped decoration, so a hit flash lights only the creature's picture. */
export const DECO = 'deco';

/** A flat disc breathing behind a picture. `fill` is its own see-through; `alpha` and `scale` are the pulse's two ends. */
function pulsingDisc(scene: Phaser.Scene, r: number, color: number, fill: number, pulse: { alpha: [number, number]; scale: [number, number]; duration: number }): Phaser.GameObjects.Image | Phaser.GameObjects.Arc {
  const s = tryStamp(scene, `disc:${r.toFixed(1)}`, r * 2 + 2, r * 2 + 2, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  });
  const obj = s ? scene.add.image(0, 0, s.key, s.frame).setTint(color).setName(DECO) : scene.add.circle(0, 0, r, color, fill);
  // A shape keeps its own see-through apart from its alpha; an image has only the one, so it carries both.
  const k = s ? fill : 1;
  const [a0, a1] = pulse.alpha;
  const [s0, s1] = pulse.scale;
  animate(scene, obj, (ms) => {
    const t = breathe(ms, pulse.duration);
    obj.setAlpha((a0 + (a1 - a0) * t) * k).setScale(s0 + (s1 - s0) * t);
  });
  return obj;
}

function goldRing(scene: Phaser.Scene, r: number, line: number): Phaser.GameObjects.Image | Phaser.GameObjects.Arc {
  const side = r * 2 + line + 2;
  const s = tryStamp(scene, `ring:${r.toFixed(1)}:${line.toFixed(1)}`, side, side, (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = line;
    ctx.strokeStyle = css(GOLD);
    ctx.stroke();
  });
  return s ? scene.add.image(0, 0, s.key, s.frame).setName(DECO) : scene.add.circle(0, 0, r, GOLD, 0).setStrokeStyle(line, GOLD);
}

/** A little four-point star. */
function sparkle(scene: Phaser.Scene, inner: number, outer: number): Phaser.GameObjects.Image | Phaser.GameObjects.Star {
  const side = outer * 2 + 2;
  const s = tryStamp(scene, `sparkle:${outer.toFixed(1)}`, side, side, (ctx) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      const r = i % 2 ? inner : outer;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = css(0xfff59d);
    ctx.fill();
  });
  return s ? scene.add.image(0, 0, s.key, s.frame).setName(DECO) : scene.add.star(0, 0, 4, inner, outer, 0xfff59d);
}

/**
 * Draw `text` in the middle of a stamp, with the very pixels a Text object would show. `side` is widened so the letters
 * land on whole pixels and stay sharp.
 */
export function textStamp(scene: Phaser.Scene, name: string, side: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle, under: (ctx: CanvasRenderingContext2D) => void): ReturnType<typeof tryStamp> {
  const done = stamped(scene, name);
  if (done) return done;
  const probe = scene.make.text({ x: 0, y: 0, text, style }, false);
  const even = (size: number): number => {
    const whole = Math.ceil(Math.max(side, size));
    return (whole - size) % 2 === 0 ? whole : whole + 1;
  };
  const out = tryStamp(scene, name, even(probe.width), even(probe.height), (ctx) => {
    under(ctx);
    ctx.drawImage(probe.canvas, -probe.width / 2, -probe.height / 2);
  });
  probe.destroy();
  return out;
}

/** The level number on its round badge, `d` across, at (`at`, `at`). */
function levelBadge(scene: Phaser.Scene, at: number, d: number, level: number): Phaser.GameObjects.GameObject[] {
  const line = Math.max(2, d * 0.08);
  const style = { fontFamily: 'Arial, sans-serif', fontSize: `${Math.max(12, Math.round(d * 0.62))}px`, color: '#ffffff', fontStyle: 'bold' };
  const s = textStamp(scene, `level:${level}:${d.toFixed(1)}`, d + line + 2, String(level), style, (ctx) => disc(ctx, d / 2, css(INK), line, css(0xffffff)));
  if (s) return [scene.add.image(at, at, s.key, s.frame).setName(DECO)];
  const badge = scene.add.circle(at, at, d / 2, INK).setStrokeStyle(line, 0xffffff);
  return [badge, scene.add.text(at, at, String(level), style).setOrigin(0.5)];
}

/** A painted prop picture (`egg`, `egg_lucky`, `sword`) fitted into a `size` square, or null when there is no art. */
export function makePropImage(scene: Phaser.Scene, name: string, size: number): Phaser.GameObjects.Image | null {
  const tex = propTexture(name, scene);
  return tex ? scene.add.image(0, 0, tex).setDisplaySize(size, size) : null;
}

/** A glossy red heart `size` wide with the dark outline of the painted art, centered at 0,0. Painted once. */
export function makeHeartArt(scene: Phaser.Scene, size: number): Phaser.GameObjects.Image {
  const s = stamp(scene, `heart:${size}`, size + 4, size + 4, (ctx) => {
    const k = size / 100;
    ctx.scale(k, k);
    const shape = (): void => {
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.bezierCurveTo(6, -40, 20, -45, 29, -43);
      ctx.bezierCurveTo(41, -40, 47, -29, 46, -17);
      ctx.bezierCurveTo(45, 8, 18, 27, 0, 43);
      ctx.bezierCurveTo(-18, 27, -45, 8, -46, -17);
      ctx.bezierCurveTo(-47, -29, -41, -40, -29, -43);
      ctx.bezierCurveTo(-20, -45, -6, -40, 0, -24);
      ctx.closePath();
    };
    const body = ctx.createRadialGradient(-18, -24, 4, -4, -8, 62);
    body.addColorStop(0, '#ff8a75');
    body.addColorStop(0.45, '#ee3b34');
    body.addColorStop(1, '#a9141c');
    shape();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#4a1c14';
    ctx.stroke();
    // Gloss: a soft bright bean on the upper left and a dot below it, and a thin warm light along the right side.
    const shine = (x: number, y: number, rx: number, ry: number, alpha: number): void => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, -0.6, 0, Math.PI * 2);
      ctx.fillStyle = css(0xffffff, alpha);
      ctx.fill();
    };
    shine(-24, -27, 13, 7.5, 0.85);
    shine(-34, -12, 3.5, 4.5, 0.7);
    ctx.beginPath();
    ctx.moveTo(37, -17);
    ctx.bezierCurveTo(36, -1, 24, 11, 10, 25);
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 170, 140, 0.65)';
    ctx.stroke();
  });
  return scene.add.image(0, 0, s.key, s.frame);
}

/** A gold star shape of outer radius `r` centered at 0,0. */
export function makeStar(scene: Phaser.Scene, r: number): Phaser.GameObjects.Star {
  return scene.add.star(0, 0, 5, r * 0.45, r, GOLD).setStrokeStyle(Math.max(3, r * 0.12), GOLD_EDGE);
}

/** A gold coin of radius `r` centered at 0,0: a gold disc with a darker rim and a raised inner ring. */
export function makeCoin(scene: Phaser.Scene, r: number): Phaser.GameObjects.Container {
  const disc = scene.add.circle(0, 0, r, GOLD).setStrokeStyle(Math.max(3, r * 0.14), GOLD_EDGE);
  const ring = scene.add.circle(0, 0, r * 0.62, 0xffee58, 1).setStrokeStyle(Math.max(2, r * 0.08), GOLD_EDGE);
  const shine = scene.add.rectangle(-r * 0.18, -r * 0.05, r * 0.14, r * 0.7, 0xfffde7, 0.9).setAngle(20);
  return scene.add.container(0, 0, [disc, ring, shine]);
}

/** A painted UI picture (`pw` x `ph` pixels) scaled to fit inside `w` x `h`, keeping its shape. Null when the picture is missing. */
function makeFittedUi(scene: Phaser.Scene, name: string, pw: number, ph: number, w: number, h: number): Phaser.GameObjects.Image | null {
  const k = Math.min(w / pw, h / ph);
  return makeUiImage(scene, name, pw * k, ph * k);
}

/** The coin jar is drawn this wide and tall (world units) and scaled to its drop target. */
export const JAR_ART_W = 180;
export const JAR_ART_H = 220;

/** A clay pot with a gold band and coins peeking out of the top. No picture file; drawn from shapes. */
export function makeJarArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const painted = makeFittedUi(scene, 'pot', 344, 384, JAR_ART_W, JAR_ART_H);
  if (painted) return scene.add.container(0, 0, [painted]);
  const g = scene.add.graphics();
  // Coins peeking out of the mouth.
  const peek: [number, number, number][] = [[-38, -78, 30], [14, -92, 32], [48, -70, 26], [-8, -66, 30]];
  for (const [x, y, r] of peek) {
    g.fillStyle(GOLD, 1);
    g.lineStyle(5, GOLD_EDGE, 1);
    g.fillCircle(x, y, r);
    g.strokeCircle(x, y, r);
    g.fillStyle(0xffee58, 1);
    g.fillCircle(x, y, r * 0.6);
  }
  // Pot body: wide belly, narrower neck.
  g.fillStyle(0x8d5a3b, 1);
  g.lineStyle(7, 0x4e342e, 1);
  g.fillRoundedRect(-62, -60, 124, 34, 12);
  g.strokeRoundedRect(-62, -60, 124, 34, 12);
  g.fillEllipse(0, 28, 168, 150);
  g.strokeEllipse(0, 28, 168, 150);
  // Shine on the belly and a gold band under the rim.
  g.fillStyle(0xb7825a, 1);
  g.fillEllipse(-40, 10, 28, 70);
  g.fillStyle(GOLD, 1);
  g.lineStyle(5, GOLD_EDGE, 1);
  g.fillRoundedRect(-58, -44, 116, 14, 6);
  g.strokeRoundedRect(-58, -44, 116, 14, 6);
  const emblem = makeCoin(scene, 30).setPosition(8, 34);
  return scene.add.container(0, 0, [g, emblem]);
}

/** The sword picture: one blade-and-tip shape, guard, handle and pommel, tilted together. Fits inside SWORD_ART. */
export function makeSwordArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const painted = makePropImage(scene, 'sword', SWORD_ART * 0.85);
  if (painted) return scene.add.container(0, 0, [painted]);
  const blade = scene.add.graphics();
  blade.fillStyle(0xcfd8dc, 1);
  blade.lineStyle(5, 0x78909c, 1);
  const pts = [new Phaser.Math.Vector2(-18, 40), new Phaser.Math.Vector2(-18, -90), new Phaser.Math.Vector2(0, -135), new Phaser.Math.Vector2(18, -90), new Phaser.Math.Vector2(18, 40)];
  blade.fillPoints(pts, true);
  blade.strokePoints(pts, true);
  blade.fillStyle(0xffffff, 0.8);
  blade.fillRect(-10, -80, 7, 110);
  const guard = scene.add.rectangle(0, 45, 110, 22, GOLD).setStrokeStyle(5, GOLD_EDGE);
  const handle = scene.add.rectangle(0, 82, 24, 52, 0x8d6e63).setStrokeStyle(5, INK);
  const pommel = scene.add.circle(0, 116, 18, GOLD).setStrokeStyle(5, GOLD_EDGE);
  return scene.add.container(0, 0, [blade, guard, handle, pommel]).setAngle(45).setPosition(0, -10);
}

/** A big ">>" fast-forward picture inside a round badge, SWORD_ART-independent: 130 wide and tall. */
export function makeSkipArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const bg = scene.add.circle(0, 0, 65, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
  const a = scene.add.triangle(-18, 0, -22, -30, -22, 30, 22, 0, INK);
  const b = scene.add.triangle(22, 0, -22, -30, -22, 30, 22, 0, INK);
  return scene.add.container(0, 0, [bg, a, b]);
}

/** Diameter of the face picture made by makeFaceArt (ring edge to ring edge, stroke included). */
export const FACE_ART = 292;

/** The element shape (triangle, square, diamond, circle) as a filled graphic of about `size` across, centered at 0,0. */
function drawElementShape(g: Phaser.GameObjects.Graphics, shape: string, size: number): void {
  const h = size / 2;
  switch (shape) {
    case 'triangle':
      g.fillTriangle(0, -h, h, h * 0.8, -h, h * 0.8);
      break;
    case 'square':
      g.fillRoundedRect(-h * 0.85, -h * 0.85, size * 0.85, size * 0.85, 24);
      break;
    case 'hexagon':
      g.fillPoints(Array.from({ length: 6 }, (_, i) => new Phaser.Math.Vector2(Math.sin((i * Math.PI) / 3) * h, -Math.cos((i * Math.PI) / 3) * h)), true);
      break;
    case 'diamond':
      g.fillPoints([new Phaser.Math.Vector2(0, -h), new Phaser.Math.Vector2(h * 0.85, 0), new Phaser.Math.Vector2(0, h), new Phaser.Math.Vector2(-h * 0.85, 0)], true);
      break;
    default:
      g.fillCircle(0, 0, h * 0.9);
  }
}

/** A player face: the element's level-1 creature picture (or its colored shape) inside a white ring edged in `ringColor`. FACE_ART across; scale to fit. */
export function makeFaceArt(scene: Phaser.Scene, data: GameData, face: string, ringColor: number): Phaser.GameObjects.Container {
  const element = data.full.elements.elements.find((x) => x.id === face);
  const color = element ? hex(element.color) : 0x999999;
  const ring = scene.add.circle(0, 0, 135, 0xffffff).setStrokeStyle(22, ringColor);
  const tex = creatureTexture(face, 1, scene);
  if (tex) return scene.add.container(0, 0, [ring, scene.add.image(0, 0, tex).setDisplaySize(215, 215)]);
  const g = scene.add.graphics();
  g.fillStyle(color, 1);
  drawElementShape(g, element?.shape ?? 'circle', 220 * 0.8);
  return scene.add.container(0, 0, [ring, g]);
}

/** Side of the book picture made by makeBookArt. */
export const BOOK_ART = 130;

/** A simple closed book: a warm cover with a darker spine, a page edge and a small gold star. BOOK_ART across. */
export function makeBookArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const painted = makePropImage(scene, 'book', BOOK_ART);
  if (painted) return scene.add.container(0, 0, [painted]);
  const h = BOOK_ART / 2;
  const pages = scene.add.rectangle(6, 0, BOOK_ART * 0.78, BOOK_ART * 0.9, 0xfff8e1).setStrokeStyle(4, 0xbcaaa4);
  const cover = scene.add.rectangle(-4, 0, BOOK_ART * 0.78, BOOK_ART * 0.92, 0xe0832f).setStrokeStyle(6, INK);
  const spine = scene.add.rectangle(-h * 0.62, 0, BOOK_ART * 0.16, BOOK_ART * 0.92, 0xb85f16).setStrokeStyle(4, INK);
  const star = makeStar(scene, 20).setPosition(6, 0);
  return scene.add.container(0, 0, [pages, cover, spine, star]);
}

/** Side of the map picture made by makeMapArt. */
export const MAP_ART = 130;

/** A folded map: a parchment with fold lines, a dotted path and a little red flag. MAP_ART across. */
export function makeMapArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const painted = makePropImage(scene, 'map', MAP_ART);
  if (painted) return scene.add.container(0, 0, [painted]);
  const w = MAP_ART * 0.92;
  const h = MAP_ART * 0.78;
  const paper = scene.add.rectangle(0, 0, w, h, 0xfff3c4).setStrokeStyle(6, INK);
  const fold = scene.add.graphics();
  fold.lineStyle(3, 0xd7b98e, 1);
  fold.lineBetween(-w / 6, -h / 2, -w / 6, h / 2);
  fold.lineBetween(w / 6, -h / 2, w / 6, h / 2);
  const dots = scene.add.graphics();
  dots.fillStyle(0x6d4c41, 1);
  for (const [x, y] of [[-0.36, 0.22], [-0.22, 0.05], [-0.06, 0.2], [0.08, 0.02], [0.2, -0.1]]) dots.fillCircle(x! * w, y! * h, 4.5);
  const pole = scene.add.rectangle(0.3 * w, -0.2 * h, 4, h * 0.42, INK);
  const flag = scene.add.graphics();
  flag.fillStyle(0xe53935, 1);
  flag.fillTriangle(0.3 * w + 2, -0.4 * h, 0.3 * w + 2, -0.16 * h, 0.3 * w + w * 0.2, -0.28 * h);
  return scene.add.container(0, 0, [paper, fold, dots, pole, flag]);
}

/** Side of the shop picture made by makeShopArt. */
export const SHOP_ART = 130;

/** A little market stall: a red and cream striped awning with scalloped edge over a wooden counter with a coin and an egg. SHOP_ART across. Drawn from shapes. */
export function makeShopArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const painted = makeFittedUi(scene, 'stall', 364, 384, SHOP_ART, SHOP_ART);
  if (painted) return scene.add.container(0, 0, [painted]);
  const g = scene.add.graphics();
  const h = SHOP_ART / 2;
  const RED = 0xe53935;
  const CREAM = 0xfff3d6;
  // Posts behind the counter.
  g.fillStyle(0x8d6e63, 1);
  g.lineStyle(4, INK, 1);
  for (const sx of [-1, 1]) {
    g.fillRect(sx * h * 0.8 - 5, -h * 0.3, 10, h * 1.1);
    g.strokeRect(sx * h * 0.8 - 5, -h * 0.3, 10, h * 1.1);
  }
  // Awning: six stripes, narrow at the top and wide at the bottom, then scallops along the edge.
  const topY = -h * 0.92;
  const botY = -h * 0.32;
  const topHalf = h * 0.7;
  const botHalf = h * 0.98;
  const n = 6;
  for (let i = 0; i < n; i++) {
    g.fillStyle(i % 2 === 0 ? RED : CREAM, 1);
    const x0t = -topHalf + (2 * topHalf * i) / n;
    const x1t = -topHalf + (2 * topHalf * (i + 1)) / n;
    const x0b = -botHalf + (2 * botHalf * i) / n;
    const x1b = -botHalf + (2 * botHalf * (i + 1)) / n;
    g.fillTriangle(x0t, topY, x1t, topY, x1b, botY);
    g.fillTriangle(x0t, topY, x1b, botY, x0b, botY);
    g.fillCircle((x0b + x1b) / 2, botY, (botHalf * 2) / n / 2);
  }
  g.lineStyle(4, INK, 1);
  g.lineBetween(-topHalf, topY, topHalf, topY);
  g.lineBetween(topHalf, topY, botHalf, botY);
  g.lineBetween(-topHalf, topY, -botHalf, botY);
  for (let i = 0; i < n; i++) {
    const mid = -botHalf + 2 * botHalf * ((i + 0.5) / n);
    g.beginPath();
    g.arc(mid, botY, (botHalf * 2) / n / 2, 0, Math.PI, false);
    g.strokePath();
  }
  // Counter.
  g.fillStyle(0xa1704a, 1);
  g.lineStyle(5, INK, 1);
  g.fillRoundedRect(-h * 0.95, h * 0.38, h * 1.9, h * 0.52, 8);
  g.strokeRoundedRect(-h * 0.95, h * 0.38, h * 1.9, h * 0.52, 8);
  g.fillStyle(0xc99a6b, 1);
  g.fillRect(-h * 0.95 + 4, h * 0.38 + 4, h * 1.9 - 8, 8);
  // Goods on the counter: an egg and a gold coin.
  g.fillStyle(CREAM, 1);
  g.lineStyle(4, INK, 1);
  g.fillEllipse(-h * 0.35, h * 0.2, h * 0.34, h * 0.42);
  g.strokeEllipse(-h * 0.35, h * 0.2, h * 0.34, h * 0.42);
  g.fillStyle(GOLD, 1);
  g.lineStyle(4, GOLD_EDGE, 1);
  g.fillCircle(h * 0.32, h * 0.26, h * 0.2);
  g.strokeCircle(h * 0.32, h * 0.26, h * 0.2);
  g.fillStyle(0xffee58, 1);
  g.fillCircle(h * 0.32, h * 0.26, h * 0.12);
  return scene.add.container(0, 0, [g]);
}
