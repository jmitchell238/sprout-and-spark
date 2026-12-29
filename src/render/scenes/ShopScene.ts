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
import { forSaleKeys, shopShelves, type ShopShelves } from '../../sim/shop';
import { ART_ENABLED } from '../art';
import { ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, colorForKind, hasCreatureArt, makeCoin, makeCreatureArt, makeJarArt, JAR_ART_H, JAR_ART_W, makePropImage } from '../draw';
import { WORLD_H, powerLook } from '../feel';
import { shopLayout, SHOP_BG_H, SHOP_BG_W, type ShopLayout } from '../shop';
import { css, disc, label, stamp, uploadStamps, type Stamp } from '../stamps';
import { cardStates, doubleTapGuard, handOff, shopSlots, shopTabKinds, startVisit, visitBuy, type CardState, type ShopSlot, type Visit } from '../shopVisit';
import { audioBus } from '../../audio/audio';

const CREAM = 0xfff3d6;
const WOOD_EDGE = 0x8d5a3b;
/** Width in picture pixels of the edge strip stretched to fill the sides on very wide screens. */
const EDGE_STRIP = 6;
/** The card grows for half of this and shrinks back, to say "got it". */
const POP_MS = 120;
/** A small copy of what was bought flies to the back arrow (to the board) in this long. */
const FLY_MS = 300;
const PLANK_H = 58;
/** The picture sits this far above the middle of its card, over the price. */
const PIC_DY = -28;

/**
 * The shop: a painted market stall with no words and nothing to scroll. The characters are big pictures down the left (the
 * four elements, then each found mix); tapping one shows all of it on the right: its egg (with a small picture of what it
 * hatches and the level), then levels 1 to 10. A level that is for sale shows its picture, level badge and a gold coin with
 * the price, greyed with a padlock when it costs too much. A level that is not for sale has no price: faded if he has made
 * it, a "?" if not. Tapping an item buys it at once and the child stays here; the back arrow takes everything bought to the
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
  private states: CardState[] = [];
  /** The cards for sale that are on screen, by key ("egg:fire", "fire:3"). */
  private cards = new Map<string, Phaser.GameObjects.Container>();
  private accept = doubleTapGuard();
  /** The character whose tab is open. */
  private selected = '';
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
    this.selected = this.rules.egg.elements[0]!.id;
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
    this.states = cardStates(this.shelves, this.saved.coins);
  }

  private onResize(): void {
    if (this.leaving) return;
    this.render();
  }

  // ---------------------------------------------------------------- drawing

  private render(): void {
    const w = this.scale.width;
    this.layout = shopLayout(w);
    this.tweens.killTweensOf(this.content.list);
    this.content.removeAll(true);
    for (const o of this.paintedBg) o.destroy();
    this.paintedBg = [];
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    this.drawStall(w);
    this.drawBack();
    this.drawCoinCounter();
    this.jar = null;
    if (this.full) this.drawJarHint();
    shopTabKinds(this.saved.found, this.rules).forEach((kind, i) => this.drawTab(kind, i));
    this.cards.clear();
    for (const slot of shopSlots(this.selected, this.states, this.saved.found, this.rules)) this.drawSlot(slot);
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
    this.paintedBg.push(this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0xa1704a).setDepth(-10));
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

  private colorOf(element: string): number {
    return colorForKind(this.data_, element);
  }

  /** A rounded card behind a tab or a slot. */
  private tileStamp(w: number, h: number, look: 'sale' | 'poor' | 'none' | 'chosen'): Stamp {
    const fill = { sale: 0xfffaf0, poor: 0xc4beb6, none: 0xd9c3a0, chosen: 0xfff0a8 }[look];
    const line = look === 'chosen' ? 12 : 6;
    return stamp(this, `tile:${w}:${h}:${look}`, w + 2, h + 2, (ctx) => {
      ctx.beginPath();
      // iPads before iOS 16 have no roundRect: square corners there.
      const [x, y, iw, ih] = [-w / 2 + line / 2, -h / 2 + line / 2, w - line, h - line];
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, iw, ih, 24);
      else ctx.rect(x, y, iw, ih);
      ctx.fillStyle = css(fill, look === 'none' ? 0.85 : 0.96);
      ctx.fill();
      ctx.lineWidth = line;
      ctx.strokeStyle = css(look === 'chosen' ? GOLD_EDGE : WOOD_EDGE);
      ctx.stroke();
    });
  }

  /** One character down the side, shown at the highest level he has made. Tapping it opens its tab. */
  private drawTab(kind: string, i: number): void {
    const r = this.layout.tabRect(i);
    const top = Math.max(1, ...this.saved.found.filter((key) => key.startsWith(`${kind}:`)).map((key) => Number(key.split(':')[1])));
    const radius = this.layout.tabPic / ART_SIZE_PER_RADIUS;
    const tab = this.button(r, () => this.openTab(kind));
    tab.add([
      this.image(this.tileStamp(r.w, r.h, kind === this.selected ? 'chosen' : 'sale'), 0, 0),
      makeCreatureArt(this, this.data_, kind, top, radius, { plain: true, badge: false }),
    ]);
  }

  private openTab(kind: string): void {
    if (this.leaving || kind === this.selected) return;
    this.selected = kind;
    audioBus.play('button');
    this.render();
  }

  /**
   * One card of the open tab: the egg or a level. For sale: picture and price, with a grey veil and padlock when it costs
   * too much. Not for sale: no price, and only a shake when tapped.
   */
  private drawSlot(slot: ShopSlot): void {
    const r = this.layout.slotRect(slot.slot);
    const state = slot.state;
    const box = this.add.container(r.x, r.y);
    box.setSize(r.w, r.h);
    box.add(this.image(this.tileStamp(r.w, r.h, !state ? 'none' : state.affordable ? 'sale' : 'poor'), 0, 0));
    if (state) {
      const plankW = Math.min(r.w - 24, 200);
      const priceY = r.h / 2 - PLANK_H / 2 - 12;
      box.add(this.picture(state).setPosition(0, PIC_DY).setAlpha(state.affordable ? 1 : 0.55));
      if (!state.affordable) box.add(this.image(this.lockStamp(), -r.w / 2 + 34, -r.h / 2 + 40));
      // The price stamp starts its text at its left edge, 40 left of its middle.
      box.add([this.image(this.plankStamp(plankW), 0, priceY), this.image(this.priceStamp(state.item.price, state.affordable), -plankW / 2 + 54 + 40, priceY)]);
      this.cards.set(state.key, box);
    } else if (slot.found) {
      box.add(this.creaturePicture(this.selected, slot.level!, this.layout.pic).setAlpha(0.35));
    } else {
      box.add(this.unknownPicture(slot.level!, this.layout.pic));
    }
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const at = p.downTime;
      this.time.delayedCall(0, () => (state ? this.onCard(state, box, at) : this.refuse(box)));
    });
    this.content.add(box);
  }

  /** A creature not made yet: a question mark with its level badge. */
  private unknownPicture(level: number, size: number): Phaser.GameObjects.Container {
    const mark = stamp(this, `unknown:${size}`, size, size, (ctx) => {
      disc(ctx, size * 0.34, css(0xbfa47c), 6, css(WOOD_EDGE));
      label(ctx, '?', 0, Math.round(size * 0.42), '#fff8e1', 'center');
    });
    const d = size * 0.3;
    const at = size / 2 - d / 2;
    return this.add.container(0, 0, [this.image(mark, 0, 0), this.image(this.badgeStamp(level, d, Math.max(2, d * 0.08), Math.round(d * 0.62)), at, at)]);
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
      // The same coin as `makeCoin` at radius 18.
      ctx.translate(-w / 2 + 29, 0);
      ctx.scale(1.15, 1.15);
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

  /** Not for sale, too dear, or no room. */
  private refuse(box: Phaser.GameObjects.Container): void {
    if (this.leaving) return;
    audioBus.play('nope');
    this.shake(box);
  }

  private onCard(state: CardState, box: Phaser.GameObjects.Container, at: number): void {
    if (this.leaving || !this.accept(state.key, at)) return;
    const result = this.full ? null : visitBuy(this.visit, state.item, this.rng, this.rules);
    if (!result || result.refused) {
      this.refuse(box);
      this.wiggleJar();
      return;
    }
    audioBus.play('buy');
    this.visit = result.visit;
    this.saved = this.visit.save;
    // Saved and on its way to disk before anything moves, so closing the game here loses nothing. Nothing waits for it.
    this.store?.save(this.saved);
    void this.store?.flush();
    this.flyToBoard(state, box.x, box.y + PIC_DY);
    this.readShelves();
    this.full = emptyCount(this.visit.board) === 0;
    this.render();
    this.bump(this.coinIcon, 1.3, 80);
    const card = this.cards.get(state.key);
    if (card) this.bump(card, 1.06, POP_MS / 2);
  }

  /** A quick grow and back. Starting again while it is still growing does not add up. */
  private bump(target: Phaser.GameObjects.Container, scale: number, ms: number): void {
    this.tweens.killTweensOf(target);
    target.setScale(1);
    this.tweens.add({ targets: target, scale, duration: ms, yoyo: true });
  }

  /** A small copy of what was bought flies to the back arrow: it has gone to the board. It outlives a redraw. */
  private flyToBoard(state: CardState, x: number, y: number): void {
    const back = this.layout.back;
    const copy = this.picture(state).setPosition(x, y).setDepth(20);
    this.tweens.add({ targets: copy, x: back.x, y: back.y, scale: 0.4, duration: FLY_MS, ease: 'Quad.In', onComplete: () => copy.destroy() });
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
