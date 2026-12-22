/**
 * The small repeated pieces of a shop card (price plank, price number, level badge, padlock) painted once into shared
 * canvas sheets and then shown as plain images. Dozens of separate Text and shape objects made the store slow to open and
 * to draw. The sheets live in the texture manager, so a second visit paints nothing.
 */
import Phaser from 'phaser';

const PAGE = 1024;
const GAP = 2;

export interface Stamp {
  key: string;
  frame: string;
}

interface Page {
  texture: Phaser.Textures.CanvasTexture;
  x: number;
  y: number;
  rowH: number;
  dirty: boolean;
}

interface Sheets {
  pages: Page[];
  made: Map<string, Stamp>;
}

const sheetsByManager = new WeakMap<Phaser.Textures.TextureManager, Sheets>();

function sheetsFor(scene: Phaser.Scene): Sheets {
  let sheets = sheetsByManager.get(scene.textures);
  if (!sheets) {
    sheets = { pages: [], made: new Map() };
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
  if (page && page.x + cw > PAGE) {
    page.x = 0;
    page.y += page.rowH + GAP;
    page.rowH = 0;
  }
  if (!page || page.y + ch > PAGE) {
    const texture = scene.textures.createCanvas(`shop:sheet:${sheets.pages.length}`, PAGE, PAGE)!;
    page = { texture, x: 0, y: 0, rowH: 0, dirty: false };
    sheets.pages.push(page);
  }
  const ctx = page.texture.context;
  ctx.save();
  ctx.translate(page.x + cw / 2, page.y + ch / 2);
  paint(ctx);
  ctx.restore();
  page.texture.add(name, 0, page.x, page.y, cw, ch);
  page.x += cw + GAP;
  page.rowH = Math.max(page.rowH, ch);
  page.dirty = true;
  const out = { key: page.texture.key, frame: name };
  sheets.made.set(name, out);
  return out;
}

/** Send the newly painted stamps to the graphics card. Call once after painting. */
export function uploadStamps(scene: Phaser.Scene): void {
  for (const page of sheetsFor(scene).pages) {
    if (!page.dirty) continue;
    page.texture.refresh();
    page.dirty = false;
  }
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
