/**
 * The three friends beside the board and the card a tap opens. Pictures only: no words to read, nothing pulsing. The
 * requests themselves live in the save (sim/requests.ts, save/friends.ts).
 *
 * The strip is built again for a friend only when something about his wish changed; per frame it does nothing but the
 * rare little hop.
 */
import Phaser from 'phaser';
import type { GameData } from '../data/schema';
import { isDone, type Request, type RequestSlots, type Reward } from '../sim/requests';
import type { FightRules } from '../sim/rules';
import { makeUiImage, uiTexture, creatureTexture } from './art';
import type { BookRecipe } from './book';
import { makeCoin, makeCreatureArt, makeCrown, makePropImage, makeSwordArt, ART_SIZE_PER_RADIUS, GOLD, GOLD_EDGE, INK, SWORD_ART } from './draw';
import { giftHop, type Rect } from './feel';
import { megaBadge } from './megaLook';
import { friendCardLayout, wishPicture, type FriendCardLayout, type WishPicture } from './friendModel';
import { animate, idle } from './idle';
import { css, disc, label, stamp } from './stamps';

const CREAM = 0xfff8e6;
const SILHOUETTE = 0x4a3f63;
const DONE_GREEN = 0x43a047;

/** The bubble, inside a friend's slot (measured from the slot's middle). */
const BUBBLE_W = 168;
const BUBBLE_H = 176;
const BUBBLE_Y = -56;
const TAIL_H = 22;
/** The little creature under his bubble. */
const FRIEND_Y = 90;
const FRIEND_SIZE = 108;
const WISH_SIZE = 118;
const TICK_D = 82;

const SLIDE_IN = 220;
const SLIDE_MS = 420;
const SWAP_WAIT = 160;
const HAPPY_UP = 46;
/** The friends hop one after another, not together. */
const HOP_APART_MS = 2300;

/** The creatures of every world: a finished wish from the last world keeps its picture. */
const allWorlds = (scene: Phaser.Scene): GameData => {
  const data = scene.registry.get('data') as GameData;
  return { ...data, ...data.full };
};

const flat = (scene: Phaser.Scene, kind: string, level: number, size: number): Phaser.GameObjects.Container =>
  makeCreatureArt(scene, allWorlds(scene), kind, level, size / ART_SIZE_PER_RADIUS, { plain: true, badge: false, labelPx: Math.round(size * 0.36) });

// ---------------------------------------------------------------- stamps

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function image(scene: Phaser.Scene, s: { key: string; frame: string }): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, s.key, s.frame);
}

/** A cream speech bubble with its tail downwards; a green edge when the wish has come true. */
function bubble(scene: Phaser.Scene, done: boolean): Phaser.GameObjects.Image {
  const h = BUBBLE_H + 2 * TAIL_H;
  return image(
    scene,
    stamp(scene, `friend:bubble:${done}`, BUBBLE_W + 4, h + 4, (ctx) => {
      const top = -BUBBLE_H / 2;
      const bottom = BUBBLE_H / 2;
      const line = done ? 10 : 6;
      const edge = css(done ? DONE_GREEN : INK);
      roundedPath(ctx, -BUBBLE_W / 2 + line / 2, top + line / 2, BUBBLE_W - line, BUBBLE_H - line, 38);
      ctx.fillStyle = css(done ? 0xeaffdc : CREAM);
      ctx.fill();
      ctx.lineWidth = line;
      ctx.strokeStyle = edge;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-20, bottom - line);
      ctx.lineTo(0, bottom + TAIL_H - 4);
      ctx.lineTo(20, bottom - line);
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-22, bottom - line / 2);
      ctx.lineTo(0, bottom + TAIL_H - 4);
      ctx.lineTo(22, bottom - line / 2);
      ctx.stroke();
    }),
  );
}

/** The soft shadow under a friend's feet. */
function shade(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Image {
  return image(
    scene,
    stamp(scene, `friend:shade:${w}`, w + 4, h + 4, (ctx) => {
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = css(0x2e4a12, 0.35);
      ctx.fill();
    }),
  );
}

/** A little gold coin, painted once (the strip is on screen all the time). */
function coinStamp(scene: Phaser.Scene, r: number): Phaser.GameObjects.Image {
  return image(
    scene,
    stamp(scene, `friend:coin:${r}`, r * 2 + 8, r * 2 + 8, (ctx) => {
      disc(ctx, r, css(GOLD), r * 0.14, css(GOLD_EDGE));
      disc(ctx, r * 0.62, css(0xffee58), Math.max(2, r * 0.08), css(GOLD_EDGE));
      ctx.rotate(0.35);
      ctx.fillStyle = css(0xfffde7, 0.9);
      ctx.fillRect(-r * 0.25, -r * 0.4, r * 0.14, r * 0.7);
    }),
  );
}

/** The big green tick. */
function tick(scene: Phaser.Scene, d: number): Phaser.GameObjects.Image {
  return image(
    scene,
    stamp(scene, `friend:tick:${d}`, d + 10, d + 10, (ctx) => {
      disc(ctx, d / 2, css(DONE_GREEN), d * 0.08, '#ffffff');
      ctx.beginPath();
      ctx.moveTo(-d * 0.26, d * 0.01);
      ctx.lineTo(-d * 0.07, d * 0.2);
      ctx.lineTo(d * 0.28, -d * 0.18);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = d * 0.15;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }),
  );
}

/** `count` round pips, the first `filled` of them full. */
function pips(scene: Phaser.Scene, count: number, filled: number, d: number): Phaser.GameObjects.Image {
  const gap = d * 0.3;
  const w = count * d + (count - 1) * gap;
  return image(
    scene,
    stamp(scene, `friend:pips:${count}:${filled}:${d}`, w + 8, d + 8, (ctx) => {
      for (let i = 0; i < count; i++) {
        ctx.save();
        ctx.translate(-w / 2 + d / 2 + i * (d + gap), 0);
        disc(ctx, d / 2, css(i < filled ? DONE_GREEN : 0xe8d9b5), Math.max(3, d * 0.12), css(INK));
        ctx.restore();
      }
    }),
  );
}

/** A dark badge with a number (a creature's level), or a gold star with one (a Mega star). */
function numberBadge(scene: Phaser.Scene, n: number, d: number, star: boolean): Phaser.GameObjects.Image {
  const side = star ? d * 1.35 : d + d * 0.1 + 2;
  return image(
    scene,
    stamp(scene, `friend:number:${star}:${n}:${d}`, side, side, (ctx) => {
      if (star) {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? d * 0.36 : d * 0.66;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = css(GOLD);
        ctx.fill();
        ctx.lineWidth = d * 0.08;
        ctx.strokeStyle = css(GOLD_EDGE);
        ctx.stroke();
      } else {
        disc(ctx, d / 2, css(INK), d * 0.09, '#ffffff');
      }
      label(ctx, String(n), 0, Math.round(d * (star ? 0.46 : 0.62)), star ? css(INK) : '#ffffff', 'center');
    }),
  );
}

function question(scene: Phaser.Scene, size: number): Phaser.GameObjects.Image {
  return image(
    scene,
    stamp(scene, `friend:question:${size}`, size, size, (ctx) => {
      ctx.font = `bold ${size * 0.8}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.12;
      ctx.strokeStyle = css(INK);
      ctx.strokeText('?', 0, size * 0.04);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('?', 0, size * 0.04);
    }),
  );
}

// ---------------------------------------------------------------- pictures

/** Two crossed swords. */
function swords(scene: Phaser.Scene, size: number): Phaser.GameObjects.GameObject[] {
  const painted = uiTexture('swords', scene) ? scene.textures.get('ui:swords').getSourceImage() : null;
  if (painted) {
    const k = size / Math.max(painted.width, painted.height);
    return [makeUiImage(scene, 'swords', painted.width * k, painted.height * k)!];
  }
  const one = (angle: number): Phaser.GameObjects.Container => {
    const sword = makeSwordArt(scene).setPosition(0, 0).setAngle(angle);
    return scene.add.container(0, 0, [sword]).setScale(size / SWORD_ART);
  };
  return [one(45), one(-45)];
}

function smallSword(scene: Phaser.Scene, size: number): Phaser.GameObjects.Container {
  return scene.add.container(0, 0, [makeSwordArt(scene)]).setScale(size / (SWORD_ART * 0.85));
}

/** The wish itself, `size` across, around (0, 0). */
function wishArt(scene: Phaser.Scene, r: Request, w: WishPicture, size: number): Phaser.GameObjects.GameObject[] {
  if (w.type === 'win') return swords(scene, size);
  const badge = size * 0.42;
  const corner = size * 0.36;
  if (w.type === 'find') {
    const tex = creatureTexture(w.kind, w.level, scene);
    const shape = tex
      ? scene.add.image(0, 0, tex).setDisplaySize(size, size).setTint(SILHOUETTE).setTintMode(Phaser.TintModes.FILL).setAlpha(0.9)
      : scene.add.circle(0, 0, size * 0.42, SILHOUETTE);
    return [shape, question(scene, Math.round(size * 0.72))];
  }
  if (w.type === 'champion') {
    const crown = makeCrown(scene, size * 0.4);
    return [flat(scene, w.kind, w.level, size * 0.9).setY(size * 0.08), scene.add.container(0, size * 0.08, [crown])];
  }
  if (w.type === 'boss') {
    // On the enemy's red, with a sword against him. No crown: that means champion.
    const red = scene.add.circle(0, 0, size * 0.52, 0xef6a5f).setStrokeStyle(Math.max(4, size * 0.04), 0xb71c1c);
    return [red, flat(scene, w.kind, w.level, size * 0.9), smallSword(scene, size * 0.66).setPosition(-corner, size * 0.22)];
  }
  const creature = flat(scene, w.kind, w.level, size);
  if (w.type === 'feed') return [creature, numberBadge(scene, megaBadge(w.level, r.level), badge, true).setPosition(corner, corner)];
  // Without art the creature's circle carries the number already.
  if (!creatureTexture(w.kind, w.level, scene)) return [creature];
  return [creature, numberBadge(scene, w.level, Math.round(badge), false).setPosition(corner, corner)];
}

/** One lucky egg, `size` high. */
function luckyEgg(scene: Phaser.Scene, size: number): Phaser.GameObjects.GameObject {
  return makePropImage(scene, 'egg_lucky', size) ?? scene.add.ellipse(0, 0, size * 0.66, size * 0.84, 0xffd600).setStrokeStyle(Math.max(3, size * 0.07), 0xff8f00);
}

/** The small picture at a bubble's corner: a coin, an egg, or three eggs. */
function rewardBadge(scene: Phaser.Scene, slot: number): Phaser.GameObjects.GameObject[] {
  if (slot === 0) return [coinStamp(scene, 24)];
  const back = image(scene, stamp(scene, 'friend:rewardDisc', 72, 72, (ctx) => disc(ctx, 32, '#ffffff', 5, css(GOLD_EDGE))));
  if (slot === 1) return [back, luckyEgg(scene, 56)];
  const eggs = [-1, 1, 0].map((i) => scene.add.container(i * 17, i === 0 ? 7 : -7, [luckyEgg(scene, 44)]));
  return [back.setScale(1.1), ...eggs];
}

// ---------------------------------------------------------------- the strip

export interface FriendInfo {
  requests: RequestSlots;
  rules: FightRules;
  /** Giant bosses are unlocked. */
  giants: boolean;
}

interface FriendView {
  signature: string;
  done: boolean;
  root: Phaser.GameObjects.Container;
}

export class FriendStrip {
  private layer: Phaser.GameObjects.Container;
  private hits: Phaser.GameObjects.Zone[] = [];
  private views: (FriendView | null)[] = [null, null, null];
  /** Slots whose friend is still arriving, and until when (scene time). */
  private settling = [0, 0, 0];
  private rects: Rect[] = [];

  constructor(
    private scene: Phaser.Scene,
    onTap: (slot: number) => void,
  ) {
    this.layer = scene.add.container(0, 0);
    for (let i = 0; i < 3; i++) {
      const hit = scene.add.zone(0, 0, 10, 10);
      hit.on('pointerdown', () => onTap(i));
      this.hits.push(hit);
    }
  }

  /** Put the strip where the layout says (a new board size or screen shape). */
  place(rects: Rect[]): void {
    this.rects = rects;
    rects.forEach((r, i) => {
      const hit = this.hits[i]!;
      hit.setPosition(r.x, r.y).setSize(r.w, r.h);
      hit.removeInteractive();
      if (this.views[i]) hit.setInteractive({ useHandCursor: true });
      const view = this.views[i];
      if (!view) return;
      this.scene.tweens.killTweensOf(view.root);
      view.root.setPosition(r.x, r.y).setAlpha(1);
    });
  }

  /** True once this friend is standing there: a second tap just after collecting does not reach the newcomer. */
  isHere(slot: number): boolean {
    return this.views[slot] !== null && this.scene.time.now >= this.settling[slot]!;
  }

  /** The middle of a friend's bubble, in the world. */
  bubbleAt(slot: number): { x: number; y: number } {
    const r = this.rects[slot]!;
    return { x: r.x, y: r.y + BUBBLE_Y };
  }

  /**
   * Make the pictures match the requests. Slots in `enter` hold a new friend: the old one (if any) leaves and the new
   * one slides in. A wish that has just come true pops its tick and the friend hops once.
   */
  sync(info: FriendInfo, enter: readonly number[] = []): void {
    for (let i = 0; i < 3; i++) {
      const r = info.requests[i];
      const view = this.views[i] ?? null;
      const entering = enter.includes(i);
      if (!r) {
        if (view) this.drop(i);
        continue;
      }
      const wish = wishPicture(r, info.rules, info.giants);
      const signature = `${r.type}:${r.kind}:${r.level}:${r.count}:${r.progress}:${r.face}:${wish.kind}:${wish.level}`;
      if (view && view.signature === signature && !entering) continue;
      const done = isDone(r);
      const became = done && !(view?.done && !entering);
      if (view) {
        if (entering) this.leave(view);
        else this.destroy(view);
      }
      this.build(i, r, wish, signature, done, became, entering ? (view ? SWAP_WAIT : i * SWAP_WAIT) : null);
    }
  }

  private destroy(view: FriendView): void {
    this.scene.tweens.killTweensOf(view.root);
    view.root.destroy();
  }

  private drop(slot: number): void {
    this.destroy(this.views[slot]!);
    this.views[slot] = null;
    this.hits[slot]!.removeInteractive();
  }

  private leave(view: FriendView): void {
    this.scene.tweens.killTweensOf(view.root);
    idle(this.scene.tweens.add({ targets: view.root, x: view.root.x - SLIDE_IN, alpha: 0, duration: SLIDE_MS / 2, ease: 'Quad.In', onComplete: () => view.root.destroy() }));
  }

  private build(slot: number, r: Request, wish: WishPicture, signature: string, done: boolean, became: boolean, enterAfter: number | null): void {
    const scene = this.scene;
    const rect = this.rects[slot]!;
    const root = scene.add.container(rect.x, rect.y);
    this.layer.add(root);

    // The little one, who hops now and then (and once when his wish comes true).
    const [kind = '', level = '1'] = (r.face || 'fire:1').split(':');
    const shadow = shade(scene, Math.round(FRIEND_SIZE * 0.8), 24).setY(FRIEND_Y + FRIEND_SIZE * 0.42);
    const hopper = scene.add.container(0, 0, [flat(scene, kind, Number(level), FRIEND_SIZE)]).setPosition(0, FRIEND_Y);
    const joy = scene.add.container(0, 0, [hopper]);
    animate(scene, hopper, (ms) => hopper.setY(FRIEND_Y + giftHop(ms + slot * HOP_APART_MS)));

    const said = scene.add.container(0, BUBBLE_Y);
    said.add(bubble(scene, done));
    const counted = r.type === 'win' && r.count > 1;
    const size = counted || r.type === 'win' ? WISH_SIZE - 16 : WISH_SIZE;
    const art = scene.add.container(0, counted ? -16 : 6, wishArt(scene, r, wish, size));
    said.add(art);
    if (counted) said.add(pips(scene, r.count, r.progress, 30).setY(BUBBLE_H / 2 - 30));
    said.add(scene.add.container(BUBBLE_W / 2 - 24, -BUBBLE_H / 2 + 22, rewardBadge(scene, slot)));
    root.add([shadow, joy, said]);

    if (done) {
      const mark = tick(scene, TICK_D).setPosition(-BUBBLE_W / 2 + 37, BUBBLE_H / 2 - 18);
      said.add(mark);
      if (became) {
        mark.setScale(0);
        idle(scene.tweens.add({ targets: mark, scale: 1, duration: 320, delay: 350, ease: 'Back.Out' }));
        idle(scene.tweens.add({ targets: joy, y: -HAPPY_UP, duration: 220, delay: 450, yoyo: true, ease: 'Quad.Out' }));
      }
    }

    this.views[slot] = { signature, done, root };
    this.hits[slot]!.setInteractive({ useHandCursor: true });
    if (enterAfter !== null) {
      this.settling[slot] = scene.time.now + enterAfter + SLIDE_MS;
      root.setPosition(rect.x - SLIDE_IN, rect.y).setAlpha(0);
      idle(scene.tweens.add({ targets: root, x: rect.x, alpha: 1, duration: SLIDE_MS, delay: enterAfter, ease: 'Back.Out' }));
    }
  }
}

// ---------------------------------------------------------------- the card

export interface FriendCardOptions {
  request: Request;
  slot: number;
  wish: WishPicture;
  recipe: BookRecipe | null;
  reward: Reward;
  onClose: () => void;
  onSwap: () => void;
  pop: boolean;
}

/** A second tap this soon after opening is the same finger: it does not close or swap. */
const CARD_GUARD_MS = 300;

/** Build the opened card into `layer` (which the caller empties to close it). */
export function buildFriendCard(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, o: FriendCardOptions): void {
  const w = scene.scale.width;
  const l = friendCardLayout(w);
  const openedAt = scene.time.now;
  const ready = (): boolean => scene.time.now - openedAt >= CARD_GUARD_MS;

  const scrim = scene.add.rectangle(w / 2, l.paper.y, w, 1200, 0x2b1d3a, 0.75).setInteractive();
  scrim.on('pointerdown', () => {
    // A beat later, so the tap that closes is not also a tap on the board underneath.
    if (ready()) scene.time.delayedCall(0, o.onClose);
  });
  // The paper swallows taps, so only a tap outside it closes.
  const paper = scene.add.zone(l.paper.x, l.paper.y, l.paper.w, l.paper.h).setInteractive();
  layer.add([scrim, paper, paperArt(scene, l)]);

  const r = o.request;
  const [kind = '', level = '1'] = (r.face || 'fire:1').split(':');
  layer.add(scene.add.ellipse(l.friend.x, l.friend.y + l.friend.h * 0.45, l.friend.w * 0.8, 44, 0x8d6e63, 0.3));
  layer.add(flat(scene, kind, Number(level), l.friend.w).setPosition(l.friend.x, l.friend.y));
  const big = scene.add.container(l.wish.x, l.wish.y, wishArt(scene, r, o.wish, r.type === 'win' ? l.wish.w * 0.82 : l.wish.w * 0.86));
  layer.add(big);
  // How: the recipe, or for a fight the board's sword button.
  layer.add(o.recipe ? recipeRow(scene, o.recipe, l.recipe) : fightButton(scene, l.recipe));
  // Something done once needs no counting: the tick on his bubble says it.
  if (r.count > 1) layer.add(pips(scene, r.count, r.progress, 70).setPosition(l.pips.x, l.pips.y));
  layer.add(rewardRow(scene, o.reward, l.reward));

  roundButton(scene, layer, l.close, () => ready() && o.onClose(), 0xffe0b2, (g) => {
    g.lineStyle(20, INK, 1);
    g.lineBetween(-26, -26, 26, 26);
    g.lineBetween(-26, 26, 26, -26);
  });
  roundButton(scene, layer, l.swap, () => ready() && o.onSwap(), 0xb3e5fc, swapIcon);
  if (o.pop) {
    big.setScale(0.4);
    scene.tweens.add({ targets: big, scale: 1, duration: 300, ease: 'Back.Out' });
  }
}

function roundButton(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, rect: Rect, onTap: () => void, fill: number, icon: (g: Phaser.GameObjects.Graphics) => void): void {
  const g = scene.add.graphics();
  icon(g);
  const circle = scene.add.circle(0, 0, rect.w / 2 - 6, fill).setStrokeStyle(8, INK);
  const button = scene.add.container(rect.x, rect.y, [circle, g]).setSize(rect.w, rect.h).setInteractive({ useHandCursor: true });
  button.on('pointerdown', () => scene.time.delayedCall(0, onTap));
  layer.add(button);
}

/** Two arrows chasing each other round a circle. */
function swapIcon(g: Phaser.GameObjects.Graphics): void {
  const r = 36;
  g.lineStyle(14, INK, 1);
  g.fillStyle(INK, 1);
  for (const start of [0, Math.PI]) {
    const from = start + 0.35;
    const to = start + Math.PI - 0.45;
    g.beginPath();
    g.arc(0, 0, r, from, to, false);
    g.strokePath();
    const x = Math.cos(to) * r;
    const y = Math.sin(to) * r;
    // The head points the way the arc is going.
    const dx = -Math.sin(to);
    const dy = Math.cos(to);
    g.fillTriangle(x + dx * 28, y + dy * 28, x - dy * 21, y + dx * 21, x + dy * 21, y - dx * 21);
  }
}

function paperArt(scene: Phaser.Scene, l: FriendCardLayout): Phaser.GameObjects.Graphics {
  const { x, y, w, h } = l.paper;
  const left = x - w / 2;
  const top = y - h / 2;
  const g = scene.add.graphics();
  g.fillStyle(0x8d5a3b, 1);
  g.lineStyle(6, INK, 1);
  g.fillRoundedRect(left - 18, top - 14, w + 36, h + 32, 44);
  g.strokeRoundedRect(left - 18, top - 14, w + 36, h + 32, 44);
  g.fillStyle(CREAM, 1);
  g.fillRoundedRect(left, top, w, h, 34);
  g.lineStyle(3, 0xecd9b2, 1);
  g.strokeRoundedRect(left + 18, top + 18, w - 36, h - 36, 24);
  g.lineStyle(4, 0xe0c693, 1);
  for (const at of [505, l.reward.y - top - 100]) g.lineBetween(left + 60, top + at, left + w - 60, top + at);
  return g;
}

/** An egg, or [left] + [right] and a champion's crown where one is needed. */
function recipeRow(scene: Phaser.Scene, recipe: BookRecipe, rect: Rect): Phaser.GameObjects.Container {
  const row = scene.add.container(rect.x, rect.y);
  if (recipe.type === 'egg') {
    row.add(makePropImage(scene, 'egg', 170) ?? scene.add.ellipse(0, 0, 130, 165, 0xfff9c4).setStrokeStyle(8, 0xffb300));
    return row;
  }
  const icon = 160;
  const dx = 165;
  const data = allWorlds(scene);
  for (const [c, side] of [[recipe.left, -1], [recipe.right, 1]] as const) {
    row.add(flat(scene, c.kind, c.level, icon).setPosition(side * dx, 0));
    if (c.champion) row.add(scene.add.container(side * dx, 0, [makeCrown(scene, icon * 0.4)]));
    else if (creatureTexture(c.kind, c.level, scene) && !data.secret.forms.some((f) => f.id === c.kind)) row.add(numberBadge(scene, c.level, 64, false).setPosition(side * dx + icon * 0.38, icon * 0.34));
  }
  row.add(scene.add.rectangle(0, 0, 66, 16, INK));
  row.add(scene.add.rectangle(0, 0, 16, 66, INK));
  return row;
}

/** The board's own sword button, so he knows where to go. */
function fightButton(scene: Phaser.Scene, rect: Rect): Phaser.GameObjects.Container {
  const d = 180;
  const badge = makeUiImage(scene, 'button', d, d * (384 / 379)) ?? scene.add.circle(0, 0, d * 0.46, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
  return scene.add.container(rect.x, rect.y, [badge, smallSword(scene, d * 0.66)]);
}

/** What he gets: coins with their number, then a lucky egg for each egg. */
function rewardRow(scene: Phaser.Scene, reward: Reward, rect: Rect): Phaser.GameObjects.Container {
  const coin = makeCoin(scene, 48);
  const amount = scene.add.text(0, 0, String(reward.coins), { fontFamily: 'Arial, sans-serif', fontSize: '56px', fontStyle: 'bold', color: '#5d4037' }).setOrigin(0, 0.5);
  const eggW = 92;
  const width = 96 + 14 + amount.width + (reward.luckyEggs > 0 ? 36 + reward.luckyEggs * eggW : 0);
  let x = -width / 2;
  coin.setPosition(x + 48, 0);
  amount.setPosition(x + 110, 0);
  x += 110 + amount.width + 36;
  const parts: Phaser.GameObjects.GameObject[] = [coin, amount];
  for (let i = 0; i < reward.luckyEggs; i++) parts.push(scene.add.container(x + eggW * (i + 0.5), 0, [luckyEgg(scene, 110)]));
  return scene.add.container(rect.x, rect.y, parts).setScale(Math.min(1, rect.w / width));
}
