import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { createBoard, creaturesMade, emptyCount, gridForFightLevel, resizeBoard, updateBest, type Board } from '../../sim/board';
import { mulberry32 } from '../../sim/rng';
import { rulesFromData, type FightRules } from '../../sim/rules';
import { buy, nextGoal, shopShelves, type ShopItem, type ShopShelves } from '../../sim/shop';
import { ART_ENABLED } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, colorForKind, hasCreatureArt, makeCoin, makeCreatureArt, makeJarArt, JAR_ART_H, JAR_ART_W, makePropImage } from '../draw';
import { WORLD_H } from '../feel';
import { shopLayout, SHOP_BG_H, SHOP_BG_W, type ShopLayout } from '../shop';
import type { ShopBuyData } from './BoardScene';
import { audioBus } from '../../audio/audio';

const CREAM = 0xfff3d6;
const WOOD_EDGE = 0x8d5a3b;
/** Width in picture pixels of the edge strip stretched to fill the sides on very wide screens. */
const EDGE_STRIP = 6;

type CreatureItem = Extract<ShopItem, { type: 'creature' }>;

/**
 * The shop: a painted market stall with no words and five shelves. One shelf per element (fire, water, earth, air): the
 * egg first (with a small picture of what it hatches and its level), then every creature the child has found, level 1
 * upward. The bottom shelf holds the found mixes (with arrows when there are more than fit). Each item shows its picture,
 * level badge, and a gold coin with the price. Items the child can pay for glow; the others are greyed with a padlock but
 * still show the price. The cheapest one they cannot afford yet bounces. Tapping a glowing item spends the coins and goes
 * back to the board, where the new creature hatches.
 */
export class ShopScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: FightRules;
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  private board!: Board;
  private shelves!: ShopShelves;
  private mixItems: CreatureItem[] = [];
  private everything: ShopItem[] = [];
  private mixPage = 0;
  private layout!: ShopLayout;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.GameObject[] = [];
  private content!: Phaser.GameObjects.Container;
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
    audioBus.enterScene('Shop');
    this.data_ = this.registry.get('data') as GameData;
    this.rules = rulesFromData(this.data_);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, this.saved.fightLevel);
    this.board = this.saved.board ? resizeBoard(this.saved.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
    this.full = emptyCount(this.board) === 0;
    this.shelves = shopShelves(this.saved.found, this.saved.best, this.rules);
    this.mixItems = this.shelves.mixes.map((m) => ({ type: 'creature', ...m }));
    this.everything = [
      ...this.shelves.elements.flatMap((e) => [e.egg, ...e.creatures.map((c): CreatureItem => ({ type: 'creature', ...c }))]),
      ...this.mixItems,
    ];
    this.mixPage = 0;
    this.busy = false;
    this.leaving = false;
    this.coinShown = this.saved.coins;
    // The seed is chosen here, in the render layer, so the sim itself never reads the clock.
    this.rng = mulberry32(Date.now() % 2147483647);
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM).setDepth(-20);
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
    if (this.full) this.drawJarHint();
    const goal = nextGoal(this.everything, this.saved.coins);
    const l = this.layout;
    this.shelves.elements.forEach((shelf, row) => {
      this.drawItem(shelf.egg, l.elementRect(row, 0), goal === shelf.egg, shelf.hatchLevel);
      for (const c of shelf.creatures) {
        const item = this.everything.find((x) => x.type === 'creature' && x.kind === c.kind && x.level === c.level)!;
        this.drawItem(item, l.elementRect(row, c.level), goal === item);
      }
    });
    this.drawMixShelf(goal);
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
      const mid = this.add.image(l.bgLeft + (SHOP_BG_W * l.scale) / 2, WORLD_H / 2, 'bg:shop').setScale(l.scale);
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

  /** The bottom shelf: this page of the found mixes, with left and right arrows only when there are more than fit. */
  private drawMixShelf(goal: ShopItem | null): void {
    const l = this.layout;
    const per = l.mixPaged ? l.mixPerPage : this.mixItems.length;
    const start = this.mixPage * per;
    this.mixItems.slice(start, start + per).forEach((item, i) => this.drawItem(item, l.mixRect(i), goal === item));
    if (!l.mixPaged) return;
    const make = (r: { x: number; y: number; w: number; h: number }, dir: -1 | 1): void => {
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
    if (this.busy || i < 0 || i >= this.layout.mixPages || i === this.mixPage) return;
    this.mixPage = i;
    this.render();
  }

  private colorOf(element: string): number {
    return colorForKind(this.data_, element);
  }

  /**
   * One item standing on its shelf: its picture (an egg also shows the creature it hatches and that creature's level), a
   * glow when affordable, a grey veil and padlock when not, and a gold coin with the price on the shelf's front face.
   * `hatchLevel` is given for an egg.
   */
  private drawItem(item: ShopItem, r: { x: number; y: number; w: number; h: number }, isGoal: boolean, hatchLevel?: number): void {
    const l = this.layout;
    const affordable = this.saved.coins >= item.price;
    const card = this.add.container(r.x, r.y);
    card.setSize(r.w, r.h);
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (affordable) {
      const glow = this.add.rectangle(0, l.picDy, r.w - 4, l.pic + 14, 0xfff176, 0.5).setStrokeStyle(6, 0xffe082);
      this.tweens.add({ targets: glow, alpha: { from: 0.2, to: 0.65 }, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      parts.push(glow);
    }
    const pic = item.type === 'egg' ? this.eggPicture(item.element, hatchLevel ?? 1, l.pic) : makeCreatureArt(this, this.data_, item.kind, item.level, l.pic / ART_SIZE_PER_RADIUS, { plain: true });
    pic.setPosition(0, l.picDy);
    parts.push(pic);
    if (!affordable) {
      parts.push(this.add.rectangle(0, l.picDy, r.w - 4, l.pic + 14, 0x9e9e9e, 0.5));
      parts.push(this.padlock(-r.w / 2 + 24, l.picDy - l.pic / 2 + 22));
    }
    const py = l.priceDy;
    parts.push(this.add.rectangle(0, py, r.w - 6, 46, 0x5d3a22, 0.72).setStrokeStyle(3, 0x3b2314));
    parts.push(makeCoin(this, 16).setPosition(-r.w / 2 + 28, py));
    parts.push(
      this.add
        .text(-r.w / 2 + 50, py, String(item.price), { fontFamily: 'Arial, sans-serif', fontSize: '34px', fontStyle: 'bold', color: affordable ? '#fff8e1' : '#d7ccc8' })
        .setOrigin(0, 0.5),
    );
    card.add(parts);
    card.setInteractive({ useHandCursor: true });
    card.on('pointerdown', () => this.time.delayedCall(0, () => this.onCard(item, card)));
    this.content.add(card);
    if (isGoal) this.tweens.add({ targets: card, y: r.y - 12, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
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
      parts.push(makeCreatureArt(this, this.data_, element, hatchLevel, mini / ART_SIZE_PER_RADIUS, { plain: true }).setPosition(mx, my));
    } else {
      parts.push(this.add.circle(mx, my, mini * 0.4, this.colorOf(element)).setStrokeStyle(3, INK));
    }
    const bd = Math.max(26, mini * 0.46);
    const bx = mx + mini * 0.32;
    const by = my + mini * 0.36;
    parts.push(this.add.circle(bx, by, bd / 2, INK).setStrokeStyle(3, 0xffffff));
    parts.push(this.add.text(bx, by, String(hatchLevel), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.round(bd * 0.66)}px`, color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));
    return this.add.container(0, 0, parts);
  }

  /** A small padlock: a body with a keyhole under a shackle. */
  private padlock(x: number, y: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics({ x, y });
    g.lineStyle(6, 0x616161, 1);
    g.beginPath();
    g.arc(0, -7, 10, Math.PI, 0, false);
    g.strokePath();
    g.fillStyle(0xbdbdbd, 1);
    g.lineStyle(3, 0x424242, 1);
    g.fillRoundedRect(-14, -5, 28, 23, 5);
    g.strokeRoundedRect(-14, -5, 28, 23, 5);
    g.fillStyle(0x424242, 1);
    g.fillCircle(0, 5, 3);
    g.fillRect(-1.5, 5, 3, 7);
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

  private onCard(item: ShopItem, card: Phaser.GameObjects.Container): void {
    if (this.busy || this.leaving) return;
    if (this.full) {
      audioBus.play('nope');
      this.shake(card);
      return;
    }
    if (this.saved.coins < item.price) {
      audioBus.play('nope');
      this.shake(card);
      return;
    }
    const result = buy(this.board, this.saved.coins, item, this.rng, this.saved.best, this.rules);
    if (result.refused) {
      audioBus.play('nope');
      this.shake(card);
      return;
    }
    this.busy = true;
    audioBus.play('buy');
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
        y: card.y + this.layout.picDy,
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
      const star = this.add.star(card.x, card.y + this.layout.picDy, 5, 8, 18, GOLD).setStrokeStyle(3, GOLD_EDGE);
      this.content.add(star);
      this.tweens.add({ targets: star, x: card.x + Math.cos(a) * 170, y: card.y + this.layout.picDy + Math.sin(a) * 170, alpha: 0, angle: 120, duration: 500, ease: 'Sine.Out' });
    }
    this.tweens.add({ targets: card, scale: 1.25, duration: 160, yoyo: true, ease: 'Back.Out', onComplete: () => this.time.delayedCall(250, onDone) });
  }

  /** Back to the board with the save exactly as it came (nothing was bought). */
  private async goBack(): Promise<void> {
    if (this.leaving || this.busy) return;
    this.leaving = true;
    audioBus.play('button');
    this.scene.start('Board', { save: this.saved });
  }
}

