/**
 * Small repeated pictures (a shop card's plank and price, a creature's level badge, rings and glows) painted once into
 * shared canvas sheets and then shown as plain images. Dozens of separate Text and shape objects made scenes slow to
 * build and, because each kind breaks the sprite batch, slow to draw. The sheets live in the texture manager, so a later
 * visit paints nothing.
 */
import type Phaser from 'phaser';
import { packStamp, STAMP_PAGE, type Cursor } from './stampPack';

/** Creature decoration stops being stamped past this many sheets (4 MB each), so a session can never grow without end. */
const MAX_PAGES = 4;
/** Bigger pictures (a reveal, the Mega moment) are too rare and large to keep. */
const MAX_STAMP = 384;

export interface Stamp {
  key: string;
  frame: string;
}

interface Page {
  texture: Phaser.Textures.CanvasTexture;
  cursor: Cursor;
  dirty: boolean;
}

interface Sheets {
  pages: Page[];
  made: Map<string, Stamp>;
  /** An upload is already waiting for the next frame. */
  waiting: boolean;
}

const sheetsByManager = new WeakMap<Phaser.Textures.TextureManager, Sheets>();

function sheetsFor(scene: Phaser.Scene): Sheets {
  let sheets = sheetsByManager.get(scene.textures);
  if (!sheets) {
    sheets = { pages: [], made: new Map(), waiting: false };
    sheetsByManager.set(scene.textures, sheets);
  }
  return sheets;
}

/** The stamp called `name` (`w` x `h` world units), painted by `paint` around its own centre the first time it is asked for. */
export function stamp(scene: Phaser.Scene, name: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Stamp {
  const sheets = sheetsFor(scene);
  const done = sheets.made.get(name);
  if (done) return done;
  const cw = Math.ceil(w);
  const ch = Math.ceil(h);
  let page = sheets.pages[sheets.pages.length - 1];
  let spot = page ? packStamp(page.cursor, cw, ch) : null;
  if (!page || !spot) {
    const texture = scene.textures.createCanvas(`stamp:sheet:${sheets.pages.length}`, STAMP_PAGE, STAMP_PAGE)!;
    page = { texture, cursor: { x: 0, y: 0, rowH: 0 }, dirty: false };
    sheets.pages.push(page);
    spot = packStamp(page.cursor, cw, ch)!;
  }
  const ctx = page.texture.context;
  ctx.save();
  ctx.translate(spot.x + cw / 2, spot.y + ch / 2);
  paint(ctx);
  ctx.restore();
  page.texture.add(name, 0, spot.x, spot.y, cw, ch);
  page.cursor = spot.next;
  page.dirty = true;
  // Whoever painted it, the new pixels reach the graphics card before the next frame is drawn.
  if (!sheets.waiting) {
    sheets.waiting = true;
    scene.game.events.once('prerender', () => upload(sheets));
  }
  const out = { key: page.texture.key, frame: name };
  sheets.made.set(name, out);
  return out;
}

/** The stamp already painted under `name`, if any. */
export function stamped(scene: Phaser.Scene, name: string): Stamp | null {
  return sheetsFor(scene).made.get(name) ?? null;
}

/** Like `stamp`, but null when the picture is too big to keep or the sheets are full: the caller then draws it live. */
export function tryStamp(scene: Phaser.Scene, name: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Stamp | null {
  const sheets = sheetsFor(scene);
  const done = sheets.made.get(name);
  if (done) return done;
  if (w > MAX_STAMP || h > MAX_STAMP) return null;
  const last = sheets.pages[sheets.pages.length - 1];
  if (sheets.pages.length >= MAX_PAGES && !(last && packStamp(last.cursor, Math.ceil(w), Math.ceil(h)))) return null;
  return stamp(scene, name, w, h, paint);
}

function upload(sheets: Sheets): void {
  sheets.waiting = false;
  for (const page of sheets.pages) {
    if (!page.dirty) continue;
    page.texture.refresh();
    page.dirty = false;
  }
}

/** Send newly painted stamps to the graphics card now (it also happens by itself before the next frame). */
export function uploadStamps(scene: Phaser.Scene): void {
  upload(sheetsFor(scene));
}

export function css(color: number, alpha = 1): string {
  return `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`;
}

/** A filled and outlined circle. */
export function disc(ctx: CanvasRenderingContext2D, r: number, fill: string, line: number, stroke: string): void {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = line;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

/** Bold Arial text whose box is centred on (x, 0), like a Phaser Text with a 0.5 vertical origin. */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, px: number, color: string, align: CanvasTextAlign): void {
  ctx.font = `bold ${px}px Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  ctx.fillStyle = color;
  ctx.fillText(text, x, (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
}
