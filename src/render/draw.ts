/**
 * Small placeholder pictures shared by the scenes (Phaser objects built from simple shapes). No game logic here.
 */
import Phaser from 'phaser';
import type { GameData } from '../data/schema';

export const GOLD = 0xffd600;
export const GOLD_EDGE = 0xff8f00;
export const INK = 0x5d4037;
/** The sword art is drawn about this tall (world units) and scaled to fit its button. */
export const SWORD_ART = 240;

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

/** Color of an element or hybrid id. */
export function colorForKind(data: GameData, kind: string): number {
  const element = data.elements.elements.find((e) => e.id === kind);
  if (element) return hex(element.color);
  const hybrid = data.creatures.hybrids.find((h) => h.id === kind);
  return hybrid ? hex(hybrid.color) : 0x999999;
}

/** True for the four pure elements (hybrids and anything else are false). */
export function isElement(data: GameData, kind: string): boolean {
  return data.elements.elements.some((e) => e.id === kind);
}

/** A gold crown shape sitting on top of a circle of `radius` (drawn at 0,0 = circle center). */
export function makeCrown(scene: Phaser.Scene, radius: number): Phaser.GameObjects.Graphics {
  const r = radius;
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

/** A placeholder creature: a colored circle with its level number; a boss gets a crown. */
export function makeCreatureDot(scene: Phaser.Scene, data: GameData, kind: string, level: number, radius: number, boss = false): Phaser.GameObjects.Container {
  const body = scene.add.circle(0, 0, radius, colorForKind(data, kind)).setStrokeStyle(Math.max(3, radius * 0.08), INK);
  const label = scene.add
    .text(0, 0, String(level), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.max(16, Math.round(radius * 0.9))}px`, color: '#ffffff', stroke: '#5d4037', strokeThickness: Math.max(3, radius * 0.18) })
    .setOrigin(0.5);
  const parts: Phaser.GameObjects.GameObject[] = [body, label];
  if (boss) parts.unshift(makeCrown(scene, radius));
  return scene.add.container(0, 0, parts);
}

/** A gold star shape of outer radius `r` centered at 0,0. */
export function makeStar(scene: Phaser.Scene, r: number): Phaser.GameObjects.Star {
  return scene.add.star(0, 0, 5, r * 0.45, r, GOLD).setStrokeStyle(Math.max(3, r * 0.12), GOLD_EDGE);
}

/** The sword picture: one blade-and-tip shape, guard, handle and pommel, tilted together. Fits inside SWORD_ART. */
export function makeSwordArt(scene: Phaser.Scene): Phaser.GameObjects.Container {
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
    case 'diamond':
      g.fillPoints([new Phaser.Math.Vector2(0, -h), new Phaser.Math.Vector2(h * 0.85, 0), new Phaser.Math.Vector2(0, h), new Phaser.Math.Vector2(-h * 0.85, 0)], true);
      break;
    default:
      g.fillCircle(0, 0, h * 0.9);
  }
}

/** A player face: the element's colored shape inside a white ring edged in `ringColor`. FACE_ART across; scale to fit. */
export function makeFaceArt(scene: Phaser.Scene, data: GameData, face: string, ringColor: number): Phaser.GameObjects.Container {
  const element = data.elements.elements.find((x) => x.id === face);
  const color = element ? hex(element.color) : 0x999999;
  const ring = scene.add.circle(0, 0, 135, 0xffffff).setStrokeStyle(22, ringColor);
  const g = scene.add.graphics();
  g.fillStyle(color, 1);
  drawElementShape(g, element?.shape ?? 'circle', 220 * 0.8);
  return scene.add.container(0, 0, [ring, g]);
}
