import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import { defaultSave, type SaveData } from '../../save/types';
import { NAME_MAX, bookLayout, bookPages, nextBookWorld, pageProgress, slotChampion, slotFound, type BookCreature, type BookLayout, type BookPage, type BookRecipe, type BookSlot } from '../book';
import { ART_ENABLED, creatureTexture, makeBackground, fitBackground, preloadWorldArt } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, SWORD_ART, colorForKind, makeCreatureArt, makeCrown, makeHeartArt, makePropImage, makeStar, makeSwordArt } from '../draw';
import { WORLD_H } from '../feel';
import { makeMegaBadge, wornCrown } from '../megaArt';
import { megaBadge, megaFeatures, megaPoints } from '../megaLook';
import type { Rect } from '../feel';
import { animate } from '../idle';
import { MonsterSprite } from '../anim/MonsterSprite';
import { monsterDef } from '../anim/monsterDefs';
import { DESC_SIZE, JOURNAL_ICON, JOURNAL_ICON_GAP, JOURNAL_NAME_MAX, JOURNAL_PLUS, STAT_HEART, STAT_SIZE, STAT_SWORD, formatStat, journalArrows, journalLayout, journalStats, journalStatsRow, journalStep, slotEntry, strongAgainst, type JournalLayout, type JournalPos } from '../journal';
import { balanceText, fitFontSize, lineHeight, wrapText } from '../textFit';
import { audioBus } from '../../audio/audio';
import { rulesFromData } from '../../sim/rules';

const CREAM = 0xfff3d6;
const SILHOUETTE = 0x3e2723;
const WORD_COLOR = '#3e2723';
/** For a moment after opening, a tap outside the book is ignored, so a child's double tap does not shut it again. */
const OUTSIDE_GUARD_MS = 350;
/** How much of the picture space a giant's standing body fills, and how far left of its middle he stands. */
const GIANT_FILL = 0.92;
const GIANT_SHIFT = 24;
/** The painted sword has clear margins: drawn this much larger than its place, it looks as big as the heart. */
const STAT_SWORD_FILL = 1.18;

/** Pages that share one name size. */
const pageKind = (page: BookPage): string => (page.mixRows ? 'mix' : page.slots.some((s) => s.secret) ? 'secret' : 'element');

/**
 * The collection book: one page per element, two for the mixes (one row per mix, four growth stages), and a secret page once
 * the first secret monster is found. Found creatures are in full color, unfound ones
 * are dark silhouettes. Each slot shows its recipe in pictures (always in color) and the character's name under it, or
 * "???" until it is found. Tap a picture or name for that character's journal page: an open storybook with a big picture,
 * the name, a short story to read aloud, what it is strong against and how it is made, with arrows to the other found
 * characters. Finding and playing need no reading; the names and stories (data/journal.json) are for reading together.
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
  /** The character whose journal page is open. */
  private journal: JournalPos | null = null;
  private openedAt = 0;
  /** The game frame in which the journal page was last built. */
  private builtFrame = -1;
  private leaving = false;

  constructor() {
    super('Book');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  preload(): void {
    // The flip button can turn to any world already reached.
    for (let world = 2; world <= Math.max(this.saved.world, this.saved.worldsSeen ?? 1); world++) preloadWorldArt(this, world);
  }

  create(): void {
    setSafe(false);
    this.found = new Set(this.saved.found);
    this.champions = new Set(this.saved.champions);
    this.openWorld(this.saved.world);
    this.journal = null;
    audioBus.enterScene('Book');
    this.leaving = false;
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM);
    this.paintedBg = makeBackground(this, backgroundFor(this.data_, 'board'), this.scale.width, WORLD_H);
    this.content = this.add.container(0, 0);
    this.popup = this.add.container(0, 0).setDepth(1000);
    this.render();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  /** The pages of one world, from its first. */
  private openWorld(world: number): void {
    this.data_ = worldView(this.registry.get('data') as GameData, world);
    this.pages = bookPages(this.data_, this.found);
    this.pageIndex = 0;
  }

  /** The button to another reached world's pages: that world's first creature, with two arrows going round. */
  private drawFlip(rect: Rect, world: number): void {
    const to = worldView(this.data_, world);
    const btn = this.button(rect, () => {
      audioBus.play('page');
      this.openWorld(world);
      const key = `bg:${backgroundFor(this.data_, 'board')}`;
      if (this.paintedBg && this.textures.exists(key)) this.paintedBg.setTexture(key);
      this.render();
    });
    const r = rect.w / 2 - 6;
    const arrows = this.add.graphics();
    // Two arrows chasing round the ring.
    for (const start of [0, Math.PI]) {
      arrows.lineStyle(10, INK, 1);
      arrows.beginPath();
      arrows.arc(0, 0, r, start + 0.5, start + 2.3);
      arrows.strokePath();
      const end = start + 2.3;
      const [x, y] = [Math.cos(end) * r, Math.sin(end) * r];
      const [tx, ty] = [-Math.sin(end), Math.cos(end)];
      arrows.fillStyle(INK, 1);
      arrows.fillTriangle(x + tx * 24, y + ty * 24, x - ty * 15, y + tx * 15, x + ty * 15, y - tx * 15);
    }
    btn.add([this.add.circle(0, 0, r, 0xd6efff).setStrokeStyle(6, 0x6fa8dc), this.plainPicture(to.elements.elements[0]!.id, 1, rect.w * 0.66), arrows]);
  }

  private onResize(): void {
    const open = this.journal;
    this.closePopup();
    this.render();
    if (open) this.openJournal(open, false);
  }

  /** Draw everything for the current page and world width. */
  private render(): void {
    const w = this.scale.width;
    const page = this.pages[this.pageIndex]!;
    const flip = nextBookWorld(this.data_.world, this.saved.worldsSeen ?? 1);
    const l = bookLayout(w, this.pages.length, page.slots.length, page.cols, page.rows, page.mixRows, page.slots.some((s) => s.secret), flip !== null);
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
    if (l.flip && flip !== null) this.drawFlip(l.flip, flip);
    this.drawProgress(l, page);
    const names = this.pages.filter((p) => pageKind(p) === pageKind(page)).flatMap((p) => p.slots.map((s) => slotEntry(this.data_, s).name));
    const nameSize = fitFontSize(names, l.slots[0]!.name, { max: NAME_MAX, maxLines: 2 });
    page.slots.forEach((slot, i) => this.drawSlot(l, slot, i, nameSize));
    l.rowRecipes.forEach((r, row) => {
      const a = l.rowArrows[row]!;
      this.content.add(this.arrowRight(a));
      this.content.add(this.recipeRow(page.slots[row * page.cols]!.recipe, r.x, r.y, l.icon, l.plus, l.iconGap));
    });
  }

  private button(rect: Rect, onTap: () => void, parent: Phaser.GameObjects.Container = this.content): Phaser.GameObjects.Container {
    const c = this.add.container(rect.x, rect.y);
    c.setSize(rect.w, rect.h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerdown', () => this.time.delayedCall(0, onTap));
    parent.add(c);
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

  private drawSlot(l: BookLayout, slot: BookSlot, i: number, nameSize: number): void {
    const s = l.slots[i]!;
    const found = slotFound(slot, this.found);
    const open = (): void => {
      audioBus.play('page');
      this.openedAt = this.time.now;
      this.openJournal({ page: this.pageIndex, slot: i }, true);
    };
    const btn = this.button(s.art, open);
    this.button(s.name, open).add(this.words(found ? slotEntry(this.data_, slot).name : '???', s.name, nameSize));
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

  /** Words centered in `box` (0,0 is its middle), wrapped by the pure text rules and never cut. */
  private words(text: string, box: Rect, size: number, align: 'center' | 'left' = 'center', wrap = wrapText): Phaser.GameObjects.Text {
    const lines = wrap(text, size, box.w);
    const out = this.add.text(0, 0, lines, { fontFamily: 'Arial, sans-serif', fontSize: `${size}px`, color: WORD_COLOR, fontStyle: 'bold', align }).setOrigin(0.5);
    out.setLineSpacing(lineHeight(size) - out.getTextMetrics().fontSize);
    // A device with a wider font than Arial shrinks the words to fit rather than spilling.
    return out.setScale(Math.min(1, box.w / out.width, box.h / out.height));
  }

  // ---------------------------------------------------------------- journal page

  private openJournal(pos: JournalPos, pop: boolean): void {
    this.closePopup();
    this.journal = pos;
    this.builtFrame = this.game.loop.frame;
    const page = this.pages[pos.page]!;
    const slot = page.slots[pos.slot]!;
    const found = slotFound(slot, this.found);
    const strong = strongAgainst(this.data_, slot.kind);
    const giant = slot.secret === true;
    const w = this.scale.width;
    const l = journalLayout(w, { found, giant, strong: strong.length > 0 });

    const scrim = this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0x2b1d3a, 0.85).setInteractive();
    scrim.on('pointerdown', () => {
      if (this.time.now - this.openedAt >= OUTSIDE_GUARD_MS) this.time.delayedCall(0, () => this.closeJournal());
    });
    // The paper swallows taps, so only a tap outside the book closes it.
    const paper = this.add.zone(l.book.x, l.book.y, l.book.w + 36, l.book.h + 36).setInteractive();
    this.popup.add([scrim, paper, this.drawPaper(l)]);

    const picture = this.journalPicture(l, slot, found);
    this.popup.add(picture);
    this.journalWords(l, slot, found, strong);
    if (l.stats) this.popup.add(this.statsRow(l.stats, slot));
    this.popup.add(this.recipeRow(slot.recipe, l.recipe.x, l.recipe.y, JOURNAL_ICON, JOURNAL_PLUS, JOURNAL_ICON_GAP));

    this.roundButton(l.close, () => this.closeJournal(), (g) => {
      g.lineStyle(20, INK, 1);
      g.lineBetween(-26, -26, 26, 26);
      g.lineBetween(-26, 26, 26, -26);
    });
    if (journalArrows(this.pages, this.found)) {
      for (const [rect, dir] of [[l.prev, -1], [l.next, 1]] as const) {
        this.roundButton(rect, () => this.turnJournal(dir), (g) => {
          g.fillStyle(INK, 1);
          g.fillTriangle(34 * dir, 0, -20 * dir, -38, -20 * dir, 38);
        });
      }
    }
    if (pop) {
      picture.setScale(0.3);
      this.tweens.add({ targets: picture, scale: 1, duration: 320, ease: 'Back.Out' });
      if (found) this.sparkle(l.picture.x, l.picture.y, l.picture.w);
    }
  }

  private turnJournal(dir: 1 | -1): void {
    // A second tap can still arrive after the book was closed. And only one turn a frame: a tappable object destroyed
    // before Phaser has taken it in stays in the input list until the scene ends.
    if (this.game.loop.frame === this.builtFrame) return;
    const next = this.journal && journalStep(this.pages, this.found, this.journal, dir);
    if (!next) return;
    audioBus.play('page');
    this.openJournal(next, false);
  }

  /** Back to the book, turned to the page of the character last shown. */
  private closeJournal(): void {
    const pos = this.journal;
    if (!pos) return;
    audioBus.play('button');
    this.closePopup();
    if (pos.page !== this.pageIndex) {
      this.pageIndex = pos.page;
      this.render();
    }
  }

  private closePopup(): void {
    this.journal = null;
    for (const child of [...this.popup.list]) this.tweens.killTweensOf(child);
    this.popup.removeAll(true);
  }

  private roundButton(rect: Rect, onTap: () => void, icon: (g: Phaser.GameObjects.Graphics) => void): void {
    const btn = this.button(rect, onTap, this.popup);
    const g = this.add.graphics();
    icon(g);
    btn.add([this.add.circle(0, 0, rect.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d), g]);
  }

  /** The open storybook: a leather cover, the edges of the other leaves, two cream pages and the fold between them. */
  private drawPaper(l: JournalLayout): Phaser.GameObjects.Graphics {
    const { x, y, w, h } = l.book;
    const left = x - w / 2;
    const top = y - h / 2;
    const g = this.add.graphics();
    g.fillStyle(0x8d5a3b, 1);
    g.lineStyle(6, INK, 1);
    g.fillRoundedRect(left - 18, top - 14, w + 36, h + 36, 34);
    g.strokeRoundedRect(left - 18, top - 14, w + 36, h + 36, 34);
    for (const [i, color] of [0xd9bf92, 0xf3e3c0, 0xd9bf92].entries()) {
      const d = 12 - i * 4;
      g.fillStyle(color, 1);
      g.fillRoundedRect(left - d * 0.7, top + d, w + d * 1.4, h, 26);
    }
    for (const side of [0, 1]) {
      const radius = side ? { tl: 4, bl: 4, tr: 26, br: 26 } : { tl: 26, bl: 26, tr: 4, br: 4 };
      const px = left + (side * w) / 2;
      g.fillStyle(0xfff8e6, 1);
      g.fillRoundedRect(px, top, w / 2, h, radius);
      g.lineStyle(3, 0xd7b98e, 1);
      g.strokeRoundedRect(px, top, w / 2, h, radius);
      g.lineStyle(3, 0xecd9b2, 1);
      g.strokeRoundedRect(px + 18, top + 18, w / 2 - 36, h - 36, 18);
    }
    // The fold: thin see-through bands, piling up darker towards the middle.
    g.fillStyle(0x8d6e63, 0.045);
    for (const half of [44, 32, 22, 13, 6]) g.fillRect(x - half, top, half * 2, h);
    g.lineStyle(3, 0xa1887f, 1);
    g.lineBetween(x, top, x, top + h);
    return g;
  }

  /** The left page: the big picture with its level badge, crown and Mega stars. Returns a container that can pop in. */
  private journalPicture(l: JournalLayout, slot: BookSlot, found: boolean): Phaser.GameObjects.Container {
    const { x, y, w: size } = l.picture;
    const c = this.add.container(x, y);
    const giant = found && slot.secret === true;
    const mega = giant ? this.bestMega(slot.kind) : 0;
    const crowned = (found && slotChampion(slot, this.champions)) || (giant && megaFeatures(mega).crown);
    const def = giant && ART_ENABLED ? monsterDef(slot.kind) : null;
    const sprite = def && this.textures.exists(def.key) ? this.stillGiant(l.picture, def, crowned) : null;
    if (sprite) c.add(sprite);
    else {
      c.add(found ? makeCreatureArt(this, this.data_, slot.kind, slot.level, size / ART_SIZE_PER_RADIUS, { plain: true, badge: false }) : this.silhouette(slot.kind, slot.level, size));
      if (crowned) {
        const r = l.crown.w / 1.12;
        c.add(this.add.container(0, l.crown.y + l.crown.h / 2 - y + r * 0.97, [makeCrown(this, r)]));
      }
    }
    const badge = l.levelBadge;
    if (giant) c.add(makeMegaBadge(this, badge.w, megaBadge(slot.level, mega)).setPosition(badge.x - x, badge.y - y));
    // The placeholder circle already carries the level.
    else if (!slot.secret && (!found || creatureTexture(slot.kind, slot.level, this))) {
      c.add(this.add.circle(badge.x - x, badge.y - y, badge.w / 2, found ? INK : SILHOUETTE).setStrokeStyle(9, 0xffffff));
      c.add(this.add.text(badge.x - x, badge.y - y, String(slot.level), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.round(badge.w * 0.6)}px`, color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));
    }
    if (giant) {
      if (l.stars) this.popup.add(this.megaStars(slot.kind, l.stars.x, l.stars.y, l.stars.w, l.stars.h));
      const zone = this.add.zone(0, 0, size, size).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.roar(sprite ? (sprite.getData('monster') as MonsterSprite) : null, mega, c));
      c.add(zone);
    }
    return c;
  }

  /**
   * A giant's moving picture fitted into `rect`, standing on its lower edge, with his crown following his head. In a
   * container (centered on the rect) that carries the MonsterSprite as data. The scene's idle loop plays him.
   */
  private stillGiant(rect: Rect, def: NonNullable<ReturnType<typeof monsterDef>>, crowned: boolean): Phaser.GameObjects.Container {
    const { bodyWidth, bodyHeight, bodyLeft } = def.anchors;
    // A little smaller than the space and left of its middle: a roar throws the head forward, towards the words.
    const scale = Math.min(rect.w / bodyWidth, rect.h / bodyHeight) * GIANT_FILL;
    const monster = new MonsterSprite(this, (bodyLeft - bodyWidth / 2) * scale - GIANT_SHIFT, rect.h / 2, scale, def);
    const out = this.add.container(0, 0, [monster.image]);
    out.setData('monster', monster);
    const crown = crowned ? wornCrown(this, megaPoints(def.id, 'idle', 0)?.crown.w ?? 80) : null;
    if (crown) out.add(crown);
    let last = 0;
    animate(this, monster.image, (ms) => {
      monster.update(ms - last);
      last = ms;
      const { action, frame } = monster.pose;
      const at = crown && megaPoints(def.id, action, frame);
      if (crown && at) crown.setPosition(monster.image.x + at.crown.x * scale, monster.image.y + at.crown.y * scale).setAngle(at.crown.angle).setScale(scale);
    });
    return out;
  }

  /** A tapped giant roars; taps while he is roaring do nothing. Without a sheet the still picture gives a hop. */
  private roar(monster: MonsterSprite | null, mega: number, picture: Phaser.GameObjects.Container): void {
    if (monster ? monster.current === 'roar' : this.tweens.isTweening(picture)) return;
    if (mega >= 1) audioBus.play('megaRoar', mega);
    else audioBus.play('roar');
    if (monster) monster.play('roar', { rate: 0.85 });
    else this.tweens.add({ targets: picture, scale: 1.08, duration: 200, yoyo: true });
  }

  /** A sword and how hard he hits, a heart and his health, as in a fight. A champion and a giant show their best. */
  private statsRow(rect: Rect, slot: BookSlot): Phaser.GameObjects.Container {
    const champion = slotChampion(slot, this.champions);
    const stats = journalStats(rulesFromData(this.data_), { kind: slot.kind, level: slot.level, champion, mega: this.bestMega(slot.kind) });
    const number = (n: number): Phaser.GameObjects.Text =>
      this.add.text(0, 0, formatStat(n), { fontFamily: 'Arial, sans-serif', fontSize: `${STAT_SIZE}px`, color: WORD_COLOR, fontStyle: 'bold' }).setOrigin(0.5);
    const hit = number(stats.hit).setName('hit');
    const health = number(stats.health).setName('health');
    const at = journalStatsRow(hit.width, health.width);
    const sword = this.add.container(at.sword, 0, [makeSwordArt(this)]).setScale((STAT_SWORD * STAT_SWORD_FILL) / (SWORD_ART * 0.85));
    const row = this.add.container(rect.x, rect.y, [sword, hit.setX(at.hit), makeHeartArt(this, STAT_HEART).setX(at.heart), health.setX(at.health)]);
    // A device with a wider font than Arial shrinks the row to fit rather than spilling.
    return row.setName('stats').setSize(at.width, rect.h).setScale(Math.min(1, rect.w / at.width));
  }

  /** The right page: name, story and what this character is strong against. */
  private journalWords(l: JournalLayout, slot: BookSlot, found: boolean, strong: BookCreature[]): void {
    const entry = slotEntry(this.data_, slot);
    const names = this.pages.flatMap((p) => p.slots.map((s) => slotEntry(this.data_, s).name));
    const nameSize = fitFontSize(names, l.name, { max: JOURNAL_NAME_MAX, maxLines: 2 });
    this.popup.add(this.words(found ? entry.name : '???', l.name, nameSize).setPosition(l.name.x, l.name.y));
    if (l.text) this.popup.add(this.words(entry.text, l.text, DESC_SIZE, 'left', balanceText).setPosition(l.text.x, l.text.y));
    const lines = this.add.graphics();
    lines.lineStyle(4, 0xe0c693, 1);
    const rule = (at: number): void => void lines.lineBetween(l.recipe.x - l.name.w / 2, at, l.recipe.x + l.name.w / 2, at);
    rule(l.name.y + l.name.h / 2 + 8);
    if (found) rule(l.recipe.y - l.recipe.h / 2 - 8);
    this.popup.add(lines);
    const r = l.strong;
    if (!r) return;
    // A sword, an arrow and the pictures of those it hits harder.
    const step = 150;
    const x = r.x - (step * (strong.length + 1)) / 2 + step / 2;
    const sword = this.add.container(x, r.y, [makeSwordArt(this)]).setScale(r.h / SWORD_ART);
    this.popup.add([sword, this.arrowRight({ x: x + step / 2, y: r.y, w: 36, h: 26 })]);
    strong.forEach((c, i) => this.popup.add(this.add.container(x + step * (i + 1), r.y, [this.plainPicture(c.kind, c.level, r.h)])));
  }

  /** A burst of small gold stars flying out from the picture. */
  private sparkle(x: number, y: number, size: number): void {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const star = this.add.star(x, y, 5, 8, 18, GOLD).setStrokeStyle(3, GOLD_EDGE).setAlpha(0.95);
      this.popup.add(star);
      this.tweens.add({
        targets: star,
        x: x + Math.cos(a) * size * 0.55,
        y: y + Math.sin(a) * size * 0.55,
        alpha: 0,
        angle: 120,
        duration: 700,
        delay: 150,
        ease: 'Sine.Out',
        onComplete: () => star.destroy(),
      });
    }
  }
}
