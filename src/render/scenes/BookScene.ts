import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { defaultSave, type SaveData } from '../../save/types';
import { bookLayout, bookPages, pageProgress, slotChampion, slotFound, type BookCreature, type BookLayout, type BookPage, type BookRecipe, type BookSlot } from '../book';
import { creatureTexture, makeBackground, fitBackground } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, colorForKind, makeCreatureArt, makePropImage, makeStar } from '../draw';
import { WORLD_H } from '../feel';
import { makeMegaBadge } from '../megaArt';
import { megaBadge } from '../megaLook';
import { audioBus } from '../../audio/audio';

const CREAM = 0xfff3d6;
const SILHOUETTE = 0x3e2723;

/**
 * The collection book: one page per element, two for the mixes (one row per mix, four growth stages), and a secret page once
 * the first secret monster is found. Found creatures are in full color, unfound ones
 * are dark silhouettes. Each slot shows its recipe in pictures (always in color). Tap a slot for a big close-up.
 * No reading needed: pictures and numbers only.
 */
export class BookScene extends Phaser.Scene {
  private data_!: GameData;
  private saved: SaveData = defaultSave();
  private found = new Set<string>();
  private champions = new Set<string>();
  private pages: BookPage[] = [];
  private pageIndex = 0;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private content!: Phaser.GameObjects.Container;
  private popup!: Phaser.GameObjects.Container;
  private leaving = false;

  constructor() {
    super('Book');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  create(): void {
    setSafe(false);
    this.data_ = this.registry.get('data') as GameData;
    this.found = new Set(this.saved.found);
    this.pages = bookPages(this.data_, this.found);
    this.champions = new Set(this.saved.champions);
    this.pageIndex = 0;
    audioBus.enterScene('Book');
    this.leaving = false;
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM);
    this.paintedBg = makeBackground(this, 'board', this.scale.width, WORLD_H);
    this.content = this.add.container(0, 0);
    this.popup = this.add.container(0, 0).setDepth(1000);
    this.render();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private onResize(): void {
    this.closePopup();
    this.render();
  }

  /** Draw everything for the current page and world width. */
  private render(): void {
    const w = this.scale.width;
    const page = this.pages[this.pageIndex]!;
    const l = bookLayout(w, this.pages.length, page.slots.length, page.cols, page.rows, page.mixRows, page.slots.some((s) => s.secret));
    this.tweens.killAll();
    this.content.removeAll(true);
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_H);
    const panel = this.add.graphics();
    panel.fillStyle(0xfffaf0, 1);
    panel.lineStyle(6, 0xd7b98e, 1);
    panel.fillRoundedRect(40, 190, w - 80, 960, 36);
    panel.strokeRoundedRect(40, 190, w - 80, 960, 36);
    this.content.add(panel);
    this.drawBack(l);
    this.drawTabs(l);
    this.drawProgress(l, page);
    page.slots.forEach((slot, i) => this.drawSlot(l, slot, i));
    l.rowRecipes.forEach((r, row) => {
      const a = l.rowArrows[row]!;
      this.content.add(this.arrowRight(a));
      this.content.add(this.recipeRow(page.slots[row * page.cols]!.recipe, r.x, r.y, l.icon, l.plus, l.iconGap));
    });
  }

  private button(rect: { x: number; y: number; w: number; h: number }, onTap: () => void): Phaser.GameObjects.Container {
    const c = this.add.container(rect.x, rect.y);
    c.setSize(rect.w, rect.h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerdown', () => this.time.delayedCall(0, onTap));
    this.content.add(c);
    return c;
  }

  private drawBack(l: BookLayout): void {
    const btn = this.button(l.back, () => void this.goBack());
    const bg = this.add.circle(0, 0, l.back.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1);
    arrow.fillTriangle(-38, 0, 8, -40, 8, 40);
    arrow.fillRect(0, -16, 38, 32);
    btn.add([bg, arrow]);
  }

  /** Back to the board with this player's save (the book never changes it). */
  private async goBack(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    audioBus.play('button');
    this.scene.start('Board', { save: this.saved });
  }

  private drawTabs(l: BookLayout): void {
    this.pages.forEach((page, i) => {
      const r = l.tabs[i]!;
      const on = i === this.pageIndex;
      const btn = this.button({ ...r, y: r.y - (on ? 14 : 0) }, () => this.setPage(i));
      const bg = this.add.rectangle(0, 0, r.w - 6, r.h - 6, on ? 0xffffff : 0xf0dcb4).setStrokeStyle(on ? 10 : 5, on ? GOLD_EDGE : 0xc9a66b);
      btn.add(bg);
      btn.add(this.plainPicture(page.tab.kind, page.tab.level, r.w * 0.78));
    });
  }

  private setPage(i: number): void {
    if (i === this.pageIndex) return;
    audioBus.play('page');
    this.pageIndex = i;
    this.render();
  }

  private drawProgress(l: BookLayout, page: BookPage): void {
    const p = pageProgress(page, this.found);
    const star = makeStar(this, 32).setPosition(l.progress.x - 80, l.progress.y);
    const text = this.add
      .text(l.progress.x - 36, l.progress.y, `${p.found}/${p.total}`, { fontFamily: 'Arial, sans-serif', fontSize: '56px', color: '#5d4037', fontStyle: 'bold' })
      .setOrigin(0, 0.5);
    this.content.add([star, text]);
  }

  private drawSlot(l: BookLayout, slot: BookSlot, i: number): void {
    const s = l.slots[i]!;
    const found = slotFound(slot, this.found);
    const btn = this.button(s.art, () => this.openPopup(slot, found));
    btn.add(this.creaturePicture(slot, found, s.art.w));
    if (found && slotChampion(slot, this.champions)) btn.add(this.championBadge(s.art.w));
    if (found && slot.secret) {
      btn.add(this.levelBadge(slot, s.art.w));
      if (s.stars) this.content.add(this.megaStars(slot.kind, s.stars.x, s.stars.y, s.stars.w, s.stars.h));
    }
    if (s.arrow && s.recipe) {
      const arrow = this.add.graphics();
      arrow.fillStyle(GOLD_EDGE, 1);
      arrow.fillTriangle(s.arrow.x, s.arrow.y - s.arrow.h / 2, s.arrow.x - s.arrow.w / 2, s.arrow.y + s.arrow.h / 2, s.arrow.x + s.arrow.w / 2, s.arrow.y + s.arrow.h / 2);
      this.content.add(arrow);
      this.content.add(this.recipeRow(slot.recipe, s.recipe.x, s.recipe.y, l.icon, l.plus, l.iconGap));
    }
  }

  /** The best Mega level this player has reached with a giant. */
  private bestMega(kind: string): number {
    return this.saved.mega?.[kind] ?? 0;
  }

  /** The gold level badge with the giant's best level, in the bottom-right corner of a picture `size` wide. */
  private levelBadge(slot: BookSlot, size: number): Phaser.GameObjects.Container {
    const d = size * 0.3;
    return makeMegaBadge(this, d, megaBadge(slot.level, this.bestMega(slot.kind))).setPosition(size / 2 - d / 2, size / 2 - d / 2);
  }

  /** One star for every Mega level, filled gold up to the best reached and only outlined after that. */
  private megaStars(kind: string, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
    const n = this.data_.secret.mega.max;
    const pitch = w / n;
    const r = Math.min(h / 2, pitch * 0.5);
    const best = this.bestMega(kind);
    const stars = Array.from({ length: n }, (_, i) =>
      this.add.star((i - (n - 1) / 2) * pitch, 0, 5, r * 0.45, r, GOLD, i < best ? 1 : 0).setStrokeStyle(3, i < best ? GOLD_EDGE : 0xbcaaa4),
    );
    return this.add.container(x, y, stars);
  }

  /** A gold triangle pointing right, filling rect r. */
  private arrowRight(r: { x: number; y: number; w: number; h: number }): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(GOLD_EDGE, 1);
    g.fillTriangle(r.x - r.w / 2, r.y - r.h / 2 - 8, r.x - r.w / 2, r.y + r.h / 2 + 8, r.x + r.w / 2, r.y);
    return g;
  }

  /** The slot's creature in color, or as a dark silhouette of the same picture. Both carry the level number. */
  private creaturePicture(slot: BookSlot, found: boolean, size: number): Phaser.GameObjects.Container {
    if (found) return makeCreatureArt(this, this.data_, slot.kind, slot.level, size / ART_SIZE_PER_RADIUS, { plain: true });
    const parts: Phaser.GameObjects.GameObject[] = [this.silhouette(slot.kind, slot.level, size)];
    if (slot.secret) return this.add.container(0, 0, parts);
    const d = size * 0.3;
    const b = size / 2 - d / 2;
    parts.push(this.add.circle(b, b, d / 2, SILHOUETTE).setStrokeStyle(Math.max(2, d * 0.08), 0xffffff));
    parts.push(this.add.text(b, b, String(slot.level), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.max(12, Math.round(d * 0.62))}px`, color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));
    return this.add.container(0, 0, parts);
  }

  /** A gold medal (circle with a star) on two ribbon tails, in the top-right corner of a picture `size` wide. */
  private championBadge(size: number): Phaser.GameObjects.Container {
    const r = size * 0.15;
    const g = this.add.graphics();
    g.fillStyle(0xe53935, 1);
    g.fillTriangle(-r * 0.7, r * 0.5, -r * 0.1, r * 0.5, -r * 0.9, r * 1.9);
    g.fillTriangle(r * 0.7, r * 0.5, r * 0.1, r * 0.5, r * 0.9, r * 1.9);
    g.lineStyle(Math.max(2, r * 0.08), INK, 1);
    g.strokeTriangle(-r * 0.7, r * 0.5, -r * 0.1, r * 0.5, -r * 0.9, r * 1.9);
    g.strokeTriangle(r * 0.7, r * 0.5, r * 0.1, r * 0.5, r * 0.9, r * 1.9);
    const medal = this.add.circle(0, 0, r, GOLD).setStrokeStyle(Math.max(3, r * 0.14), GOLD_EDGE);
    const star = this.add.star(0, 0, 5, r * 0.28, r * 0.62, 0xfffde7).setStrokeStyle(Math.max(2, r * 0.08), GOLD_EDGE);
    return this.add.container(size / 2 - r * 0.9, -size / 2 + r * 0.9, [g, medal, star]);
  }

  private silhouette(kind: string, level: number, size: number): Phaser.GameObjects.GameObject {
    const tex = creatureTexture(kind, level, this);
    if (tex) return this.add.image(0, 0, tex).setDisplaySize(size, size).setTint(SILHOUETTE).setTintMode(Phaser.TintModes.FILL).setAlpha(0.85);
    return this.add.circle(0, 0, size / 2, SILHOUETTE, 0.85);
  }

  /** The creature picture with no level number (tabs). */
  private plainPicture(kind: string, level: number, size: number): Phaser.GameObjects.GameObject {
    const tex = creatureTexture(kind, level, this);
    if (tex) return this.add.image(0, 0, tex).setDisplaySize(size, size);
    return this.add.circle(0, 0, size * 0.42, colorForKind(this.data_, kind)).setStrokeStyle(5, INK);
  }

  private recipeIcon(c: BookCreature, size: number): Phaser.GameObjects.Container {
    return makeCreatureArt(this, this.data_, c.kind, c.level, size / ART_SIZE_PER_RADIUS, { plain: true, champion: c.champion === true });
  }

  /** The recipe in pictures, always in full color: an egg, or [left] + [right]. Centered at x,y. */
  private recipeRow(recipe: BookRecipe, x: number, y: number, icon: number, plus: number, gap: number): Phaser.GameObjects.Container {
    const row = this.add.container(x, y);
    if (recipe.type === 'egg') {
      const egg = makePropImage(this, 'egg', icon);
      row.add(egg ?? this.add.ellipse(0, 0, icon * 0.8, icon, 0xfff8e1).setStrokeStyle(5, INK));
      return row;
    }
    const dx = (icon + plus + 2 * gap) / 2;
    row.add(this.recipeIcon(recipe.left, icon).setPosition(-dx, 0));
    row.add(this.recipeIcon(recipe.right, icon).setPosition(dx, 0));
    const bar = Math.max(4, plus * 0.22);
    row.add(this.add.rectangle(0, 0, plus, bar, INK));
    row.add(this.add.rectangle(0, 0, bar, plus, INK));
    return row;
  }

  // ---------------------------------------------------------------- close-up

  private openPopup(slot: BookSlot, found: boolean): void {
    this.closePopup();
    const w = this.scale.width;
    const size = Math.min(480, WORLD_H * 0.42);
    const scrim = this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0x2b1d3a, 0.85).setInteractive();
    scrim.on('pointerdown', () => this.time.delayedCall(0, () => this.closePopup()));
    const cy = 450;
    const parts: Phaser.GameObjects.GameObject[] = [this.creaturePicture(slot, found, size)];
    if (found && slotChampion(slot, this.champions)) parts.push(this.championBadge(size));
    const giant = found && slot.secret === true;
    if (giant) parts.push(this.levelBadge(slot, size));
    const pic = this.add.container(w / 2, cy, parts).setScale(0.3);
    const recipe = this.recipeRow(slot.recipe, w / 2, cy + size / 2 + 150, 130, 64, 14);
    this.popup.add([scrim, pic, recipe]);
    if (giant) this.popup.add(this.megaStars(slot.kind, w / 2, cy + size / 2 + 36, 480, 56));
    this.tweens.add({ targets: pic, scale: 1, duration: 320, ease: 'Back.Out' });
    if (found) this.sparkle(w / 2, cy, size);
  }

  private closePopup(): void {
    for (const child of [...this.popup.list]) this.tweens.killTweensOf(child);
    this.popup.removeAll(true);
  }

  /** A burst of small gold stars flying out from the picture. */
  private sparkle(x: number, y: number, size: number): void {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const star = this.add.star(x, y, 5, 8, 18, GOLD).setStrokeStyle(3, GOLD_EDGE).setAlpha(0.95);
      this.popup.add(star);
      this.tweens.add({
        targets: star,
        x: x + Math.cos(a) * size * 0.62,
        y: y + Math.sin(a) * size * 0.62,
        alpha: 0,
        angle: 120,
        duration: 700,
        delay: 150,
        ease: 'Sine.Out',
      });
    }
  }
}
