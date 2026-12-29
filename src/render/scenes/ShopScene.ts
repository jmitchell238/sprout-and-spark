import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { worldView } from '../../data/worlds';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { createBoard, emptyCount, gridForFightLevel, resizeBoard } from '../../sim/board';
import { mulberry32 } from '../../sim/rng';
import { luckyRules, saleRules } from '../../save/hatch';
import { rulesFromData, type FightRules } from '../../sim/rules';
import { forSaleKeys, shopShelves, type ShopItem, type ShopShelves } from '../../sim/shop';
import { ART_ENABLED } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, colorForKind, hasCreatureArt, makeCoin, makeCreatureArt, makeJarArt, JAR_ART_H, JAR_ART_W, makePropImage } from '../draw';
import { WORLD_H, powerLook } from '../feel';
import { shopLayout, SHOP_BG_H, SHOP_BG_W, type ShopLayout } from '../shop';
import { css, disc, label, stamp, uploadStamps, type Stamp } from '../stamps';
import { cardStates, changedCards, doubleTapGuard, handOff, startVisit, visitBuy, type CardState, type Visit } from '../shopVisit';
import { audioBus } from '../../audio/audio';

const CREAM = 0xfff3d6;
const WOOD_EDGE = 0x8d5a3b;
/** Width in picture pixels of the edge strip stretched to fill the sides on very wide screens. */
const EDGE_STRIP = 6;
/** The card grows for half of this and shrinks back, to say "got it". */
const POP_MS = 120;
/** A small copy of what was bought flies to the back arrow (to the board) in this long. */
const FLY_MS = 300;
const PLANK_H = 46;

type Spot = { x: number; y: number; w: number; h: number };

interface Card {
  state: CardState;
  rect: Spot;
  box: Phaser.GameObjects.Container;
  price: Phaser.GameObjects.Image;
  /** The grey wash and padlock; made the first time the card cannot be paid for. */
  veil: Phaser.GameObjects.GameObject[];
}

type CreatureItem = Extract<ShopItem, { type: 'creature' }>;

/**
 * The shop: a painted market stall with no words and five shelves. One shelf per element (fire, water, earth, air): the
 * egg first (with a small picture of what it hatches and its level), then every creature the child has found, level 1
 * upward. The bottom shelf holds the found mixes (with arrows when there are more than fit). Each item shows its picture,
 * level badge, and a gold coin with the price. Items the child cannot pay for are greyed with a padlock but still show
 * the price. Tapping an item buys it at once and the child stays here; the back arrow takes everything bought to the
 * board, where it all hatches together. Nothing in the shop moves until it is touched.
 */
export class ShopScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: FightRules;
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  /** Everything bought since the shop opened; `saved` is always its newest save. */
  private visit!: Visit;
  private shelves!: ShopShelves;
  private mixItems: CreatureItem[] = [];
  private states: CardState[] = [];
  private cards = new Map<string, Card>();
  private accept = doubleTapGuard();
  private mixPage = 0;
  private layout!: ShopLayout;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.GameObject[] = [];
  private content!: Phaser.GameObjects.Container;
  private coinText!: Phaser.GameObjects.Text;
  private coinIcon!: Phaser.GameObjects.Container;
  private rng: () => number = mulberry32(1);
  private leaving = false;
  private full = false;
  private jar: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Shop');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Shop');
    this.data_ = worldView(this.registry.get('data') as GameData, this.saved.world);
    this.rules = saleRules(luckyRules(rulesFromData(this.data_), this.saved, this.data_), this.saved, this.data_);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, this.saved.fightLevel);
    const board = this.saved.board ? resizeBoard(this.saved.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
    this.full = emptyCount(board) === 0;
    this.visit = startVisit(this.saved, board);
    this.accept = doubleTapGuard();
    this.readShelves();
    this.mixPage = 0;
    this.leaving = false;
    // The seed is chosen here, in the render layer, so the sim itself never reads the clock.
    this.rng = mulberry32(Date.now() % 2147483647);
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM).setDepth(-20);
    this.content = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private readShelves(): void {
    this.shelves = shopShelves(forSaleKeys(this.saved.found, this.saved.best, this.rules), this.saved.best, this.rules);
    this.mixItems = this.shelves.mixes.map((m) => ({ type: 'creature', ...m }));
    this.states = cardStates(this.shelves, this.saved.coins);
  }

  private onResize(): void {
    if (this.leaving) return;
    this.render();
  }

  // ---------------------------------------------------------------- drawing

  private render(): void {
    const w = this.scale.width;
    this.layout = shopLayout(w, this.mixItems.length);
    this.mixPage = Math.min(this.mixPage, this.layout.mixPages - 1);
    this.tweens.killAll();
    this.content.removeAll(true);
    for (const o of this.paintedBg) o.destroy();
    this.paintedBg = [];
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    this.drawStall(w);
    this.drawBack();
    this.drawCoinCounter();
    this.jar = null;
    if (this.full) this.drawJarHint();
    this.cards.clear();
    for (const state of this.states) this.drawCard(state);
    this.drawMixArrows();
    uploadStamps(this);
  }

  private button(rect: { x: number; y: number; w: number; h: number }, onTap: () => void): Phaser.GameObjects.Container {
    const c = this.add.container(rect.x, rect.y);
    c.setSize(rect.w, rect.h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerdown', () => this.time.delayedCall(0, onTap));
    this.content.add(c);
    return c;
  }

  /**
   * The painted stall, drawn at full world height and centered (so the shelves sit at fixed heights). On screens wider than
   * the picture the left and right edge strips are stretched out to fill the sides. With the art off, plain planks.
   */
  private drawStall(w: number): void {
    const l = this.layout;
    if (ART_ENABLED && this.textures.exists('bg:shop')) {
      const tex = this.textures.get('bg:shop');
      // Name the whole picture: once the edge strips are added as frames, the default frame would be the first of them.
      const mid = this.add.image(l.bgLeft + (SHOP_BG_W * l.scale) / 2, WORLD_H / 2, 'bg:shop', '__BASE').setScale(l.scale);
      this.paintedBg.push(mid);
      const side = l.bgLeft;
      if (side > 0) {
        if (!tex.has('edgeL')) tex.add('edgeL', 0, 0, 0, EDGE_STRIP, SHOP_BG_H);
        if (!tex.has('edgeR')) tex.add('edgeR', 0, SHOP_BG_W - EDGE_STRIP, 0, EDGE_STRIP, SHOP_BG_H);
        this.paintedBg.push(
          this.add.image(side / 2, WORLD_H / 2, 'bg:shop', 'edgeL').setDisplaySize(side + 1, WORLD_H),
          this.add.image(w - side / 2, WORLD_H / 2, 'bg:shop', 'edgeR').setDisplaySize(side + 1, WORLD_H),
        );
      }
      this.paintedBg.forEach((o) => (o as Phaser.GameObjects.Image).setDepth(-10));
      mid.setDepth(-9);
      return;
    }
    const g = this.add.graphics().setDepth(-10);
    g.fillStyle(0xa1704a, 1);
    g.lineStyle(6, INK, 1);
    for (const y of l.shelfY) {
      g.fillRoundedRect(l.span.left, y, l.span.right - l.span.left, 40 * l.scale, 10);
      g.strokeRoundedRect(l.span.left, y, l.span.right - l.span.left, 40 * l.scale, 10);
    }
    this.paintedBg.push(g);
  }

  private drawBack(): void {
    const b = this.layout.back;
    const btn = this.button(b, () => this.goBack());
    const bg = this.add.circle(0, 0, b.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1);
    arrow.fillTriangle(-38, 0, 8, -40, 8, 40);
    arrow.fillRect(0, -16, 38, 32);
    btn.add([bg, arrow]);
  }

  /** The same gold coin and number as the board's counter, on a cream plaque. */
  private drawCoinCounter(): void {
    const p = this.layout.plaque;
    const plaque = this.add.graphics();
    plaque.fillStyle(0xfffaf0, 1);
    plaque.lineStyle(6, WOOD_EDGE, 1);
    plaque.fillRoundedRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 30);
    plaque.strokeRoundedRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 30);
    this.coinIcon = this.add.container(this.layout.coin.x, this.layout.coin.y, [makeCoin(this, 30)]);
    this.coinText = this.add
      .text(this.layout.coin.x + 40, this.layout.coin.y, String(this.saved.coins), { fontFamily: 'Arial, sans-serif', fontSize: '52px', color: '#5d4037' })
      .setOrigin(0, 0.5);
    this.content.add([plaque, this.coinIcon, this.coinText]);
  }

  /** A full board: a coin pot stands in the corner to say "sell something to make room". */
  private drawJarHint(): void {
    const j = this.layout.jar;
    this.jar = makeJarArt(this).setScale(Math.min(j.w / JAR_ART_W, j.h / JAR_ART_H)).setPosition(j.x, j.y);
    this.content.add(this.jar);
  }

  private wiggleJar(): void {
    const jar = this.jar;
    if (!jar || this.tweens.isTweening(jar)) return;
    this.tweens.add({ targets: jar, angle: { from: -8, to: 8 }, duration: 80, yoyo: true, repeat: 1, onComplete: () => jar.setAngle(0) });
  }

  /** Where a card stands: its shelf slot, or its place on this page of the mix shelf (null when on another page). */
  private rectFor(state: CardState): Spot | null {
    const l = this.layout;
    const item = state.item;
    if (item.type === 'egg') return l.elementRect(this.shelves.elements.findIndex((s) => s.element === item.element), 0);
    const row = this.shelves.elements.findIndex((s) => s.element === item.kind);
    if (row >= 0) return l.elementRect(row, item.level);
    const per = l.mixPaged ? l.mixPerPage : this.mixItems.length;
    const i = this.mixItems.findIndex((m) => m.kind === item.kind && m.level === item.level) - this.mixPage * per;
    return i >= 0 && i < per ? l.mixRect(i) : null;
  }

  /** The bottom shelf gets left and right arrows only when there are more mixes than fit. */
  private drawMixArrows(): void {
    const l = this.layout;
    if (!l.mixPaged) return;
    const make = (r: Spot, dir: -1 | 1): void => {
      const enabled = dir < 0 ? this.mixPage > 0 : this.mixPage < l.mixPages - 1;
      const btn = this.button(r, () => this.setMixPage(this.mixPage + dir));
      const bg = this.add.circle(0, 0, r.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
      const tri = this.add.graphics();
      tri.fillStyle(INK, 1);
      tri.fillTriangle(dir * 36, 0, -dir * 22, -38, -dir * 22, 38);
      btn.add([bg, tri]);
      btn.setAlpha(enabled ? 1 : 0.3);
    };
    make(l.mixPrev, -1);
    make(l.mixNext, 1);
  }

  private setMixPage(i: number): void {
    if (this.leaving || i < 0 || i >= this.layout.mixPages || i === this.mixPage) return;
    this.mixPage = i;
    this.render();
  }

  private colorOf(element: string): number {
    return colorForKind(this.data_, element);
  }

  /**
   * One item standing on its shelf: its picture (an egg also shows the creature it hatches and that creature's level), a
   * grey veil and padlock when it costs too much, and a gold coin with the price on the shelf's front face.
   */
  private drawCard(state: CardState): void {
    const r = this.rectFor(state);
    if (!r) return;
    const l = this.layout;
    const box = this.add.container(r.x, r.y);
    box.setSize(r.w, r.h);
    const pic = this.picture(state);
    pic.setPosition(0, l.picDy);
    const plank = this.image(this.plankStamp(r.w - 6), 0, l.priceDy);
    const price = this.image(this.priceStamp(state.item.price, state.affordable), -r.w / 2 + 50 + 40, l.priceDy);
    box.add([pic, plank, price]);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const at = p.downTime;
      this.time.delayedCall(0, () => this.onCard(state.key, at));
    });
    this.content.add(box);
    const card: Card = { state, rect: r, box, price, veil: [] };
    this.cards.set(state.key, card);
    this.grey(card);
    // Paint the greyed look now too, so a purchase has nothing new to send to the graphics card.
    this.priceStamp(state.item.price, false);
    this.lockStamp();
  }

  /** Put the grey wash and padlock on (or take them off) and print the price in the matching color. */
  private grey(card: Card): void {
    const { rect, box, state } = card;
    const l = this.layout;
    if (!state.affordable && card.veil.length === 0) {
      const wash = this.add.image(0, l.picDy, '__WHITE').setDisplaySize(rect.w - 4, l.pic + 14).setTint(0x9e9e9e).setAlpha(0.5);
      const lock = this.image(this.lockStamp(), -rect.w / 2 + 24, l.picDy - l.pic / 2 + 22);
      card.veil = [wash, lock];
      box.addAt(wash, 1);
      box.addAt(lock, 2);
    }
    for (const o of card.veil) (o as Phaser.GameObjects.Image).setVisible(!state.affordable);
    const s = this.priceStamp(state.item.price, state.affordable);
    card.price.setTexture(s.key, s.frame);
  }

  private image(s: Stamp, x: number, y: number): Phaser.GameObjects.Image {
    return this.add.image(x, y, s.key, s.frame);
  }

  private picture(state: CardState): Phaser.GameObjects.Container {
    const item = state.item;
    const size = this.layout.pic;
    return item.type === 'egg' ? this.eggPicture(item.element, state.hatchLevel ?? 1, size) : this.creaturePicture(item.kind, item.level, size);
  }

  /** A creature with its level badge (the same size and corner as `makeCreatureArt`, painted once per level). */
  private creaturePicture(kind: string, level: number, size: number): Phaser.GameObjects.Container {
    const radius = size / ART_SIZE_PER_RADIUS;
    // Without a painted picture the placeholder circle carries its own number.
    if (!hasCreatureArt(this, kind, level)) return makeCreatureArt(this, this.data_, kind, level, radius, { plain: true });
    const art = makeCreatureArt(this, this.data_, kind, level, radius, { plain: true, badge: false });
    const d = size * 0.3 * powerLook(0).badgeScale;
    const at = size / 2 - (size * 0.3) / 2;
    art.add(this.image(this.badgeStamp(level, d, Math.max(2, d * 0.08), Math.max(12, Math.round(d * 0.62))), at, at));
    return art;
  }

  private badgeStamp(level: number, d: number, line: number, px: number): Stamp {
    return stamp(this, `badge:${level}:${d.toFixed(1)}:${line.toFixed(1)}`, d + line + 2, d + line + 2, (ctx) => {
      disc(ctx, d / 2, css(INK), line, css(0xffffff));
      label(ctx, String(level), 0, px, '#ffffff', 'center');
    });
  }

  /** The dark price plank with its gold coin. */
  private plankStamp(w: number): Stamp {
    return stamp(this, `plank:${w.toFixed(1)}`, w + 6, PLANK_H + 6, (ctx) => {
      ctx.fillStyle = css(0x5d3a22, 0.72);
      ctx.fillRect(-w / 2, -PLANK_H / 2, w, PLANK_H);
      ctx.lineWidth = 3;
      ctx.strokeStyle = css(0x3b2314);
      ctx.strokeRect(-w / 2, -PLANK_H / 2, w, PLANK_H);
      // The same coin as `makeCoin` at radius 16, 28 in from the card's left edge (the plank is 6 narrower than the card).
      ctx.translate(-w / 2 + 25, 0);
      disc(ctx, 16, css(GOLD), 3, css(GOLD_EDGE));
      disc(ctx, 16 * 0.62, css(0xffee58), 2, css(GOLD_EDGE));
      ctx.translate(-16 * 0.18, -16 * 0.05);
      ctx.rotate((20 * Math.PI) / 180);
      ctx.fillStyle = css(0xfffde7, 0.9);
      ctx.fillRect(-16 * 0.07, -16 * 0.35, 16 * 0.14, 16 * 0.7);
    });
  }

  private priceStamp(price: number, affordable: boolean): Stamp {
    const color = affordable ? '#fff8e1' : '#d7ccc8';
    // 80 wide, text starting at its left edge: room for any price (up to 4 digits).
    return stamp(this, `price:${price}:${color}`, 80, 42, (ctx) => label(ctx, String(price), -40, 34, color, 'left'));
  }

  /** A painted (or coloured) egg for an element, with a small picture of the creature it hatches and that creature's level. */
  private eggPicture(element: string, hatchLevel: number, size: number): Phaser.GameObjects.Container {
    const eggSize = size * 0.82;
    const parts: Phaser.GameObjects.GameObject[] = [];
    const painted = makePropImage(this, 'egg', eggSize);
    if (painted) {
      painted.setPosition(-size * 0.1, size * 0.04);
      parts.push(painted);
      const tint = this.add.ellipse(-size * 0.1, size * 0.1, eggSize * 0.5, eggSize * 0.6, this.colorOf(element), 0.5);
      parts.push(tint);
    } else {
      const g = this.add.graphics();
      const ew = eggSize * 0.76;
      const eh = eggSize;
      g.fillStyle(this.colorOf(element), 1);
      g.lineStyle(5, INK, 1);
      g.fillEllipse(-size * 0.1, size * 0.04, ew, eh);
      g.strokeEllipse(-size * 0.1, size * 0.04, ew, eh);
      g.fillStyle(0xffffff, 0.7);
      g.fillCircle(-size * 0.1 - ew * 0.22, size * 0.04 - eh * 0.22, ew * 0.1);
      parts.push(g);
    }
    // What it hatches: a small creature in a cream bubble with its level number.
    const mini = size * 0.5;
    const mx = size / 2 - mini / 2;
    const my = -size / 2 + mini / 2;
    parts.push(this.add.circle(mx, my, mini / 2 + 3, 0xfff3d6, 0.95).setStrokeStyle(3, WOOD_EDGE));
    if (hasCreatureArt(this, element, hatchLevel)) {
      parts.push(this.creaturePicture(element, hatchLevel, mini).setPosition(mx, my));
    } else {
      parts.push(this.add.circle(mx, my, mini * 0.4, this.colorOf(element)).setStrokeStyle(3, INK));
    }
    const bd = Math.max(26, mini * 0.46);
    const bx = mx + mini * 0.32;
    const by = my + mini * 0.36;
    parts.push(this.image(this.badgeStamp(hatchLevel, bd, 3, Math.round(bd * 0.66)), bx, by));
    return this.add.container(0, 0, parts);
  }

  /** A small padlock: a body with a keyhole under a shackle. */
  private lockStamp(): Stamp {
    return stamp(this, 'lock', 36, 44, (ctx) => {
      ctx.lineWidth = 6;
      ctx.strokeStyle = css(0x616161);
      ctx.beginPath();
      ctx.arc(0, -7, 10, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      // iPads before iOS 16 have no roundRect: square corners there.
      if (typeof ctx.roundRect === 'function') ctx.roundRect(-14, -5, 28, 23, 5);
      else ctx.rect(-14, -5, 28, 23);
      ctx.fillStyle = css(0xbdbdbd);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = css(0x424242);
      ctx.stroke();
      ctx.fillStyle = css(0x424242);
      ctx.beginPath();
      ctx.arc(0, 5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-1.5, 5, 3, 7);
    });
  }

  // ---------------------------------------------------------------- input

  private shake(card: Phaser.GameObjects.Container): void {
    if (card.getData('shaking')) return;
    card.setData('shaking', true);
    const baseX = card.x;
    this.tweens.add({
      targets: card,
      x: { from: baseX - 10, to: baseX + 10 },
      duration: 60,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        card.x = baseX;
        card.setData('shaking', false);
      },
    });
  }

  private onCard(key: string, at: number): void {
    const card = this.cards.get(key);
    if (!card || this.leaving || !this.accept(key, at)) return;
    const result = this.full ? null : visitBuy(this.visit, card.state.item, this.rng, this.rules);
    if (!result || result.refused) {
      audioBus.play('nope');
      this.shake(card.box);
      this.wiggleJar();
      return;
    }
    audioBus.play('buy');
    this.visit = result.visit;
    this.saved = this.visit.save;
    // Saved and on its way to disk before anything moves, so closing the game here loses nothing. Nothing waits for it.
    this.store?.save(this.saved);
    void this.store?.flush();
    this.coinText.setText(String(this.saved.coins));
    this.bump(this.coinIcon, 1.3, 80);
    this.flyToBoard(card);
    this.refreshCards(key);
  }

  /** Change only the cards a purchase touched, then pop the one that was bought. */
  private refreshCards(bought: string): void {
    const before = this.states;
    this.readShelves();
    const changes = changedCards(before, this.states);
    // A new mix would move the others along the bottom shelf, so that rare case draws everything again.
    const moved = changes.added.some((c) => c.item.type === 'creature' && !this.shelves.elements.some((s) => c.item.type === 'creature' && s.element === c.item.kind));
    if (!this.full && emptyCount(this.visit.board) === 0) {
      this.full = true;
      this.drawJarHint();
    }
    if (moved) {
      this.render();
    } else {
      for (const state of changes.redrawn) {
        this.cards.get(state.key)?.box.destroy();
        this.drawCard(state);
      }
      for (const state of changes.added) this.drawCard(state);
      for (const state of changes.regreyed) {
        const card = this.cards.get(state.key);
        if (!card) continue;
        card.state = state;
        this.grey(card);
      }
      uploadStamps(this);
    }
    const card = this.cards.get(bought);
    if (card) this.bump(card.box, 1.15, POP_MS / 2);
  }

  /** A quick grow and back. Starting again while it is still growing does not add up. */
  private bump(target: Phaser.GameObjects.Container, scale: number, ms: number): void {
    this.tweens.killTweensOf(target);
    target.setScale(1);
    this.tweens.add({ targets: target, scale, duration: ms, yoyo: true });
  }

  /** A small copy of what was bought flies to the back arrow: it has gone to the board. */
  private flyToBoard(card: Card): void {
    const l = this.layout;
    const copy = this.picture(card.state).setPosition(card.rect.x, card.rect.y + l.picDy);
    this.content.add(copy);
    this.tweens.add({ targets: copy, x: l.back.x, y: l.back.y, scale: 0.4, duration: FLY_MS, ease: 'Quad.In', onComplete: () => copy.destroy() });
  }

  /** Back to the board, taking everything bought on this visit so it hatches there. */
  private goBack(): void {
    if (this.leaving) return;
    this.leaving = true;
    audioBus.play('button');
    void this.store?.flush();
    this.scene.start('Board', { save: this.saved, shopBuy: handOff(this.visit) });
  }
}
