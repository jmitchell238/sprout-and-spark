import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { createBoard, creaturesMade, emptyCount, eggLevel, gridForFightLevel, resizeBoard, updateBest, type Board } from '../../sim/board';
import { mulberry32 } from '../../sim/rng';
import { rulesFromData, type FightRules } from '../../sim/rules';
import { buy, nextGoal, shopItems, type ShopItem } from '../../sim/shop';
import { fitBackground, makeBackground } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, JAR_ART_H, JAR_ART_W, colorForKind, makeCoin, makeCreatureArt, makeJarArt } from '../draw';
import { WORLD_H } from '../feel';
import { shopLayout, SHOP_CARD_H, SHOP_CARD_W, type ShopLayout } from '../shop';
import type { ShopBuyData } from './BoardScene';

const CREAM = 0xfff3d6;
const RED = 0xe53935;
const WOOD = 0xdcae7a;
const WOOD_EDGE = 0x8d5a3b;
/** The picture on a card is this big, and sits this far above the card's middle. */
const PIC = 150;
const PIC_DY = -42;
const PRICE_DY = 88;

/**
 * The shop: a market stall with no words. Big picture cards (element eggs first, then every creature the child has
 * found, cheapest first) on wooden shelves, each with a gold coin and its price. Cards the child can pay for glow;
 * the others are greyed with a padlock but still show the price. The cheapest one they cannot afford yet bounces.
 * Tapping a glowing card spends the coins and goes back to the board, where the new creature hatches.
 */
export class ShopScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: FightRules;
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  private board!: Board;
  private items: ShopItem[] = [];
  private eggCount = 0;
  private pageIndex = 0;
  private layout!: ShopLayout;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private content!: Phaser.GameObjects.Container;
  private cards = new Map<number, Phaser.GameObjects.Container>();
  private coinText!: Phaser.GameObjects.Text;
  private coinIcon!: Phaser.GameObjects.Container;
  private rng: () => number = mulberry32(1);
  private busy = false;
  private leaving = false;
  private full = false;
  /** The coin number being shown (it counts down while coins fly to the bought item). */
  private coinShown = 0;

  constructor() {
    super('Shop');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  create(): void {
    setSafe(false);
    this.data_ = this.registry.get('data') as GameData;
    this.rules = rulesFromData(this.data_);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, this.saved.fightLevel);
    this.board = this.saved.board ? resizeBoard(this.saved.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
    this.full = emptyCount(this.board) === 0;
    this.items = shopItems(this.saved.found, this.saved.best, this.rules);
    this.eggCount = this.items.filter((i) => i.type === 'egg').length;
    this.pageIndex = 0;
    this.busy = false;
    this.leaving = false;
    this.coinShown = this.saved.coins;
    // The seed is chosen here, in the render layer, so the sim itself never reads the clock.
    this.rng = mulberry32(Date.now() % 2147483647);
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM);
    this.paintedBg = makeBackground(this, 'board', this.scale.width, WORLD_H);
    this.content = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private onResize(): void {
    if (this.busy || this.leaving) return;
    this.render();
  }

  // ---------------------------------------------------------------- drawing

  private render(): void {
    const w = this.scale.width;
    this.layout = shopLayout(w, this.items.length, this.eggCount);
    this.pageIndex = Math.min(this.pageIndex, this.layout.pages - 1);
    this.tweens.killAll();
    this.content.removeAll(true);
    this.cards.clear();
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_H);
    this.drawShelves();
    this.drawAwning(w);
    this.drawBack();
    this.drawCoinCounter();
    if (this.full) this.drawJarHint();
    this.drawArrows();
    this.drawDots();
    const goal = nextGoal(this.items, this.saved.coins);
    this.items.forEach((item, i) => {
      const placed = this.layout.cardFor(i);
      if (!placed || placed.page !== this.pageIndex) return;
      this.drawCard(i, item, placed.rect, item === goal);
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

  /** A striped red and cream awning across the top with a scalloped edge. */
  private drawAwning(w: number): void {
    const g = this.add.graphics();
    const stripe = 110;
    const n = Math.ceil(w / stripe);
    const bottom = 150;
    for (let i = 0; i < n; i++) {
      g.fillStyle(i % 2 === 0 ? RED : CREAM, 1);
      g.fillRect(i * stripe, 0, stripe, bottom);
      g.fillCircle(i * stripe + stripe / 2, bottom, stripe / 2);
    }
    g.lineStyle(6, INK, 1);
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc(i * stripe + stripe / 2, bottom, stripe / 2, 0, Math.PI, false);
      g.strokePath();
    }
    this.content.add(g);
  }

  /** Wooden shelf planks the cards stand on, and a wooden counter at the bottom. */
  private drawShelves(): void {
    const g = this.add.graphics();
    g.fillStyle(0xa1704a, 1);
    g.lineStyle(6, INK, 1);
    for (const p of this.layout.planks) {
      g.fillRoundedRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 10);
      g.strokeRoundedRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 10);
    }
    this.content.add(g);
  }

  private drawBack(): void {
    const b = this.layout.back;
    const btn = this.button(b, () => void this.goBack());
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
      .text(this.layout.coin.x + 40, this.layout.coin.y, String(this.coinShown), { fontFamily: 'Arial, sans-serif', fontSize: '52px', color: '#5d4037' })
      .setOrigin(0, 0.5);
    this.content.add([plaque, this.coinIcon, this.coinText]);
  }

  /** A full board: a coin pot pulses in the corner to say "sell something to make room". */
  private drawJarHint(): void {
    const j = this.layout.jar;
    const art = makeJarArt(this).setScale(Math.min(j.w / JAR_ART_W, j.h / JAR_ART_H)).setPosition(j.x, j.y);
    this.content.add(art);
    this.tweens.add({ targets: art, angle: { from: -6, to: 6 }, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private drawArrows(): void {
    if (this.layout.pages <= 1) return;
    const make = (r: { x: number; y: number; w: number; h: number }, dir: -1 | 1): void => {
      const enabled = dir < 0 ? this.pageIndex > 0 : this.pageIndex < this.layout.pages - 1;
      const btn = this.button(r, () => this.setPage(this.pageIndex + dir));
      const bg = this.add.circle(0, 0, r.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
      const tri = this.add.graphics();
      tri.fillStyle(INK, 1);
      tri.fillTriangle(dir * 40, 0, -dir * 24, -42, -dir * 24, 42);
      btn.add([bg, tri]);
      btn.setAlpha(enabled ? 1 : 0.3);
    };
    make(this.layout.prev, -1);
    make(this.layout.next, 1);
  }

  private drawDots(): void {
    if (this.layout.pages <= 1) return;
    this.layout.dots.forEach((d, i) => {
      const on = i === this.pageIndex;
      this.content.add(this.add.circle(d.x, d.y, on ? 14 : 10, on ? GOLD : 0xd7b98e).setStrokeStyle(4, on ? GOLD_EDGE : 0xa1704a));
    });
  }

  private setPage(i: number): void {
    if (this.busy || i < 0 || i >= this.layout.pages || i === this.pageIndex) return;
    this.pageIndex = i;
    this.render();
  }

  private colorOf(element: string): number {
    return colorForKind(this.data_, element);
  }

  /** One item: a wooden tile, its picture and level badge, and a gold coin with the price below. */
  private drawCard(index: number, item: ShopItem, r: { x: number; y: number }, isGoal: boolean): void {
    const affordable = this.saved.coins >= item.price;
    const card = this.add.container(r.x, r.y);
    card.setSize(SHOP_CARD_W, SHOP_CARD_H);
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (affordable) {
      const glow = this.add.rectangle(0, 0, SHOP_CARD_W + 30, SHOP_CARD_H + 30, 0xfff176, 0.55).setStrokeStyle(8, 0xffe082);
      this.tweens.add({ targets: glow, alpha: { from: 0.25, to: 0.7 }, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      parts.push(glow);
    }
    const tile = this.add.graphics();
    tile.fillStyle(WOOD, 1);
    tile.lineStyle(8, WOOD_EDGE, 1);
    tile.fillRoundedRect(-SHOP_CARD_W / 2, -SHOP_CARD_H / 2, SHOP_CARD_W, SHOP_CARD_H, 22);
    tile.strokeRoundedRect(-SHOP_CARD_W / 2, -SHOP_CARD_H / 2, SHOP_CARD_W, SHOP_CARD_H, 22);
    tile.fillStyle(0xfff3d6, 1);
    tile.fillRoundedRect(-SHOP_CARD_W / 2 + 14, -SHOP_CARD_H / 2 + 14, SHOP_CARD_W - 28, 170, 14);
    parts.push(tile);
    const pic = item.type === 'egg' ? this.eggPicture(item.element) : makeCreatureArt(this, this.data_, item.kind, item.level, PIC / ART_SIZE_PER_RADIUS, { plain: true });
    pic.setPosition(0, PIC_DY);
    parts.push(pic);
    if (!affordable) {
      parts.push(this.add.rectangle(0, PIC_DY - 6, SHOP_CARD_W - 28, 170, 0x9e9e9e, 0.55));
      parts.push(this.padlock(-SHOP_CARD_W / 2 + 46, -SHOP_CARD_H / 2 + 46));
    }
    parts.push(this.add.rectangle(0, PRICE_DY, SHOP_CARD_W - 40, 58, 0x8d5a3b, 0.35));
    parts.push(makeCoin(this, 24).setPosition(-48, PRICE_DY));
    parts.push(
      this.add
        .text(-14, PRICE_DY, String(item.price), { fontFamily: 'Arial, sans-serif', fontSize: '46px', fontStyle: 'bold', color: affordable ? '#fff8e1' : '#d7ccc8', stroke: '#4e342e', strokeThickness: 7 })
        .setOrigin(0, 0.5),
    );
    card.add(parts);
    card.setInteractive({ useHandCursor: true });
    card.on('pointerdown', () => this.time.delayedCall(0, () => this.onCard(index, item, card)));
    this.content.add(card);
    this.cards.set(index, card);
    if (isGoal) this.tweens.add({ targets: card, y: r.y - 14, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  /** A coloured egg for an element, with a level badge showing what it will hatch at. */
  private eggPicture(element: string): Phaser.GameObjects.Container {
    const color = this.colorOf(element);
    const g = this.add.graphics();
    g.fillStyle(color, 1);
    g.lineStyle(6, INK, 1);
    g.fillEllipse(0, 0, 104, 136);
    g.strokeEllipse(0, 0, 104, 136);
    g.fillStyle(0xffffff, 0.8);
    g.fillCircle(-24, -34, 11);
    g.fillStyle(0xffffff, 0.6);
    g.fillCircle(20, 6, 9);
    g.fillCircle(-12, 36, 8);
    g.fillStyle(0xffffff, 0.4);
    g.fillEllipse(-26, -6, 14, 40);
    const level = eggLevel(element, this.saved.best, this.rules, false);
    const bx = PIC / 2 - 22;
    const badge = this.add.circle(bx, bx, 22, INK).setStrokeStyle(3, 0xffffff);
    const num = this.add.text(bx, bx, String(level), { fontFamily: 'Arial, sans-serif', fontSize: '28px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    return this.add.container(0, 0, [g, badge, num]);
  }

  /** A small padlock: a body with a keyhole under a shackle. */
  private padlock(x: number, y: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics({ x, y });
    g.lineStyle(7, 0x616161, 1);
    g.beginPath();
    g.arc(0, -8, 12, Math.PI, 0, false);
    g.strokePath();
    g.fillStyle(0xbdbdbd, 1);
    g.lineStyle(4, 0x424242, 1);
    g.fillRoundedRect(-17, -6, 34, 28, 6);
    g.strokeRoundedRect(-17, -6, 34, 28, 6);
    g.fillStyle(0x424242, 1);
    g.fillCircle(0, 6, 4);
    g.fillRect(-1.5, 6, 3, 9);
    return g;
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

  private onCard(index: number, item: ShopItem, card: Phaser.GameObjects.Container): void {
    if (this.busy || this.leaving) return;
    if (this.full) {
      this.shake(card);
      return;
    }
    if (this.saved.coins < item.price) {
      this.shake(card);
      return;
    }
    const result = buy(this.board, this.saved.coins, item, this.rng, this.saved.best, this.rules);
    if (result.refused) {
      this.shake(card);
      return;
    }
    this.busy = true;
    const foundBefore = [...this.saved.found];
    const found = new Set(foundBefore);
    for (const made of creaturesMade(result.events)) found.add(`${made.kind}:${made.level}`);
    const before = this.saved.coins;
    this.saved = { ...this.saved, coins: result.coins, board: result.board, best: updateBest(this.saved.best, result.events, this.rules), found: [...found] };
    this.store?.save(this.saved);
    const flushed = this.store ? this.store.flush() : Promise.resolve();
    this.flyCoins(card, item.price, before, () => {
      this.pop(card, () => {
        void flushed.then(() => {
          const shopBuy: ShopBuyData = { events: result.events, foundBefore };
          this.scene.start('Board', { save: this.saved, shopBuy });
        });
      });
    });
  }

  /** Coins hop from the counter to the item; the counter counts down as they leave. */
  private flyCoins(card: Phaser.GameObjects.Container, price: number, before: number, onDone: () => void): void {
    const n = Math.min(8, Math.max(3, price));
    const from = this.layout.coin;
    for (let i = 0; i < n; i++) {
      const coin = makeCoin(this, 22).setPosition(from.x, from.y);
      this.content.add(coin);
      const last = i === n - 1;
      this.tweens.add({
        targets: coin,
        x: card.x,
        y: card.y + PIC_DY,
        scale: 0.8,
        duration: 420,
        delay: i * 70,
        ease: 'Quad.In',
        onStart: () => {
          this.coinShown = last ? before - price : before - Math.round((price * (i + 1)) / n);
          this.coinText.setText(String(this.coinShown));
          this.tweens.killTweensOf(this.coinIcon);
          this.coinIcon.setScale(1);
          this.tweens.add({ targets: this.coinIcon, scale: 1.3, duration: 80, yoyo: true });
        },
        onComplete: () => {
          coin.destroy();
          if (last) onDone();
        },
      });
    }
  }

  /** The item pops (a quick grow and a ring of gold stars), then `onDone`. */
  private pop(card: Phaser.GameObjects.Container, onDone: () => void): void {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const star = this.add.star(card.x, card.y + PIC_DY, 5, 8, 18, GOLD).setStrokeStyle(3, GOLD_EDGE);
      this.content.add(star);
      this.tweens.add({ targets: star, x: card.x + Math.cos(a) * 170, y: card.y + PIC_DY + Math.sin(a) * 170, alpha: 0, angle: 120, duration: 500, ease: 'Sine.Out' });
    }
    this.tweens.add({ targets: card, scale: 1.25, duration: 160, yoyo: true, ease: 'Back.Out', onComplete: () => this.time.delayedCall(250, onDone) });
  }

  /** Back to the board with the save exactly as it came (nothing was bought). */
  private async goBack(): Promise<void> {
    if (this.leaving || this.busy) return;
    this.leaving = true;
    this.scene.start('Board', { save: this.saved });
  }
}

