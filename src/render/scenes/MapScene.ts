import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { enemyTeamFor, giantsUnlocked, isGiantBossLevel, type EnemyTeam } from '../../sim/fight';
import { rulesFromData, type FightRules } from '../../sim/rules';
import { makeBackground, fitBackground, preloadWorldArt } from '../art';
import { makeBuddy } from '../hatchArt';
import { valleyGiants, valleyOpen } from '../valley';
import { FACE_ART, GOLD, GOLD_EDGE, INK, makeCreatureArt, makeFaceArt, makeStar } from '../draw';
import { WORLD_H } from '../feel';
import { MAP_TAP_SLOP, clampScroll, mapNodes, mapScrollFor, mapWorldWidth, type MapNode } from '../map';
import { audioBus } from '../../audio/audio';

const CREAM = 0xfff3d6;
const BACK = { x: 85, y: 80, w: 130, h: 130 };
/** Where the button to Giant Valley sits: `right` from the right edge. */
const VALLEY_BUTTON = { right: 135, y: 135, r: 105 };
/** The worlds and their achievements, under the valley button. */
const WORLDS_BUTTON = { right: 135, y: 380, r: 105 };

/**
 * The level map: a winding dotted path with one node per fight level. Drag sideways to look around (works with touch).
 * Tap the glowing current node to fight it; other nodes only wiggle. Pictures and numbers only.
 */
export class MapScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: FightRules;
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private hills!: Phaser.GameObjects.Graphics;
  private content!: Phaser.GameObjects.Container;
  private fixed!: Phaser.GameObjects.Container;
  private nodes: MapNode[] = [];
  private nodeViews = new Map<number, Phaser.GameObjects.Container>();
  private leaving = false;
  private press: { id: number; x: number; y: number; scroll: number; dragging: boolean; onBack: boolean; onValley: boolean; onWorlds: boolean } | null = null;

  constructor() {
    super('Map');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  preload(): void {
    preloadWorldArt(this, this.saved.world);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Map');
    this.data_ = worldView(this.registry.get('data') as GameData, this.saved.world);
    this.rules = rulesFromData(this.data_);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    this.leaving = false;
    this.press = null;
    this.nodeViews.clear();
    this.background = this.add.rectangle(0, 0, 10, 10, CREAM).setScrollFactor(0);
    this.paintedBg = makeBackground(this, backgroundFor(this.data_, 'map'), this.scale.width, WORLD_H)?.setScrollFactor(0) ?? null;
    this.hills = this.add.graphics().setScrollFactor(0.4);
    this.content = this.add.container(0, 0);
    this.fixed = this.add.container(0, 0).setScrollFactor(0).setDepth(100);
    this.cameras.main.setScroll(0, 0);
    this.render(mapScrollFor(this.saved.fightLevel, this.scale.width));
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onCancel, this);
    this.input.on('gameout', this.onCancel, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.input.off('pointerdown', this.onDown, this);
      this.input.off('pointermove', this.onMove, this);
      this.input.off('pointerup', this.onUp, this);
      this.input.off('pointerupoutside', this.onCancel, this);
      this.input.off('gameout', this.onCancel, this);
      this.scale.off('resize', this.onResize, this);
    });
  }

  private onResize(): void {
    this.render(this.cameras.main.scrollX);
  }

  /** Draw the whole map for the current world width, then scroll to `scroll` (kept inside the path). */
  private render(scroll: number): void {
    const w = this.scale.width;
    this.tweens.killAll();
    this.content.removeAll(true);
    this.fixed.removeAll(true);
    this.nodeViews.clear();
    const giants = this.giants();
    this.nodes = mapNodes(this.saved.fightLevel, undefined, (level) => giants && isGiantBossLevel(level, this.rules));
    const worldW = mapWorldWidth(this.nodes);
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_H);
    if (this.paintedBg) this.hills.clear();
    else this.drawHills(worldW, w);
    this.drawPath();
    for (const node of this.nodes) this.drawNode(node);
    this.drawBack();
    this.drawValleyButton();
    this.drawWorldsButton();
    this.cameras.main.setScroll(clampScroll(scroll, worldW, w), 0);
  }

  /** Soft green hills along the bottom; they scroll slower than the path. */
  private drawHills(worldW: number, viewW: number): void {
    this.hills.clear();
    this.hills.fillStyle(0xc8e6c9, 1);
    const span = viewW + (worldW - viewW) * 0.4;
    for (let x = 0; x < span + 400; x += 520) this.hills.fillEllipse(x, WORLD_H + 20, 700, 260);
    this.hills.fillStyle(0xa5d6a7, 1);
    for (let x = 260; x < span + 400; x += 640) this.hills.fillEllipse(x, WORLD_H + 80, 600, 220);
  }

  /** A thick soft dotted path joining the nodes (smooth between them). Done stretches are green, the rest tan or the world's own color. */
  private drawPath(): void {
    const g = this.add.graphics();
    this.content.add(g);
    const path = this.data_.worlds[this.data_.world - 1]?.path;
    const ahead = path ? parseInt(path.slice(1), 16) : 0xd7b98e;
    for (let i = 1; i < this.nodes.length; i++) {
      const a = this.nodes[i - 1]!;
      const b = this.nodes[i]!;
      g.fillStyle(a.state === 'done' ? 0x66bb6a : ahead, 1);
      const steps = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 34);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const eased = (1 - Math.cos(Math.PI * t)) / 2;
        g.fillCircle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * eased, 10);
      }
    }
  }

  private numberBadge(level: number, y: number, locked: boolean): Phaser.GameObjects.Container {
    const bg = this.add.circle(0, 0, 34, locked ? 0x9e9e9e : INK).setStrokeStyle(4, 0xffffff);
    const num = this.add.text(0, 0, String(level), { fontFamily: 'Arial, sans-serif', fontSize: level >= 100 ? '28px' : '36px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    return this.add.container(0, y, [bg, num]);
  }

  /** Has this player unlocked giant bosses? Until then nothing on the map hints at them. */
  private giants(): boolean {
    return giantsUnlocked(this.saved.found, this.rules);
  }

  private enemyAt(level: number): EnemyTeam {
    return enemyTeamFor(level, this.rules, this.giants());
  }

  private drawNode(node: MapNode): void {
    const view = this.add.container(node.x, node.y);
    this.content.add(view);
    this.nodeViews.set(node.level, view);
    const r = node.size / 2;
    const locked = node.state === 'locked';
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (node.state === 'current') {
      const glow = this.add.circle(0, 0, r + 22, GOLD, 0.55);
      parts.push(glow);
      this.tweens.add({ targets: glow, scale: 1.18, alpha: 0.25, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    const fill = node.state === 'done' ? 0xa5d6a7 : node.state === 'current' ? 0xfff8e1 : 0xe0e0e0;
    const edge = node.state === 'done' ? 0x43a047 : node.state === 'current' ? GOLD_EDGE : 0xbdbdbd;
    parts.push(this.add.circle(0, 0, r, fill).setStrokeStyle(node.boss ? 12 : 8, edge));
    if (node.boss) {
      const team = this.enemyAt(node.level);
      const boss = team.enemies.find((e) => e.boss) ?? team.enemies[0];
      if (boss) {
        // A giant's picture is drawn plain (no crown, ring or sparkles), big enough to fill the node.
        const art = makeCreatureArt(this, this.data_, boss.kind, boss.level, r * (node.giant ? 0.8 : 0.62), { boss: true, plain: node.giant });
        if (locked) art.setAlpha(0.7);
        parts.push(art);
      }
    }
    if (node.state === 'current') {
      const face = this.faceArt(node.boss ? r * 0.5 : r * 1.55);
      if (face) parts.push(node.boss ? face.setPosition(-r * 0.62, r * 0.5) : face);
    }
    if (node.state === 'done') parts.push(makeStar(this, node.boss ? 38 : 30).setPosition(0, -r - 34));
    parts.push(this.numberBadge(node.level, r + 4, locked));
    view.add(parts);
    if (node.state === 'current') view.add(this.enemyPreview(r));
  }

  /** The player's face, `size` across, or null when no player is chosen. */
  private faceArt(size: number): Phaser.GameObjects.Container | null {
    const player = this.store?.currentPlayer() ?? null;
    if (!player) return null;
    const art = makeFaceArt(this, this.data_, player.face, parseInt(player.color.slice(1), 16));
    return this.add.container(0, 0, [art]).setScale(size / FACE_ART);
  }

  /** A small preview above the current node: the first enemy and how many there are. */
  private enemyPreview(r: number): Phaser.GameObjects.Container {
    const team = this.enemyAt(this.saved.fightLevel);
    const first = team.enemies[0];
    const row = this.add.container(0, -r - 70);
    if (!first) return row;
    if (team.giant) {
      // He comes alone: just his face, no count.
      row.add(makeCreatureArt(this, this.data_, first.kind, first.level, 46, { plain: true }));
      return row;
    }
    const face = makeCreatureArt(this, this.data_, first.kind, first.level, 36, { boss: first.boss });
    face.setPosition(-30, 0);
    const count = this.add.text(30, 0, `x${team.enemies.length}`, { fontFamily: 'Arial, sans-serif', fontSize: '44px', fontStyle: 'bold', color: '#5d4037' }).setOrigin(0, 0.5);
    row.add([face, count]);
    return row;
  }

  private drawBack(): void {
    const btn = this.add.container(BACK.x, BACK.y);
    btn.setSize(BACK.w, BACK.h);
    const bg = this.add.circle(0, 0, BACK.w / 2 - 6, 0xffe0b2).setStrokeStyle(8, 0xffb74d);
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1);
    arrow.fillTriangle(-38, 0, 8, -40, 8, 40);
    arrow.fillRect(0, -16, 38, 32);
    btn.add([bg, arrow]);
    this.fixed.add(btn);
  }

  /** The way to Giant Valley: his first giant's picture, top right. Not there before he has a giant. */
  private drawValleyButton(): void {
    const kind = valleyGiants(this.saved, this.data_)[0];
    if (!kind) return;
    const btn = this.add.container(this.scale.width - VALLEY_BUTTON.right, VALLEY_BUTTON.y);
    const g = this.add.graphics();
    g.fillStyle(0xfff8e6, 1).fillCircle(0, 0, VALLEY_BUTTON.r);
    g.lineStyle(10, 0x8d5a3b, 1).strokeCircle(0, 0, VALLEY_BUTTON.r);
    btn.add([g, makeBuddy(this, this.data_.full, kind, VALLEY_BUTTON.r * 1.75).setY(VALLEY_BUTTON.r * 0.84)]);
    this.fixed.add(btn);
  }

  private overValley(p: Phaser.Input.Pointer): boolean {
    return valleyOpen(this.saved, this.data_) && Math.hypot(p.x - (this.scale.width - VALLEY_BUTTON.right), p.y - VALLEY_BUTTON.y) <= VALLEY_BUTTON.r + 10;
  }

  /** A gold cup: the worlds he has reached, and what is left to do in each. */
  private drawWorldsButton(): void {
    const g = this.add.graphics();
    g.fillStyle(0xfff8e6, 1).fillCircle(0, 0, WORLDS_BUTTON.r);
    g.lineStyle(10, 0x8d5a3b, 1).strokeCircle(0, 0, WORLDS_BUTTON.r);
    g.lineStyle(12, 0xffa000, 1).strokeCircle(-38, -22, 22).strokeCircle(38, -22, 22);
    g.fillStyle(0xffc107, 1).fillRoundedRect(-42, -56, 84, 70, { tl: 6, tr: 6, bl: 38, br: 38 });
    g.fillRect(-9, 10, 18, 30).fillRoundedRect(-36, 36, 72, 22, 8);
    g.fillStyle(0xfff59d, 1).fillRect(-26, -46, 10, 36);
    this.fixed.add(this.add.container(this.scale.width - WORLDS_BUTTON.right, WORLDS_BUTTON.y, [g]));
  }

  private overWorlds(p: Phaser.Input.Pointer): boolean {
    return Math.hypot(p.x - (this.scale.width - WORLDS_BUTTON.right), p.y - WORLDS_BUTTON.y) <= WORLDS_BUTTON.r + 10;
  }

  // ---------------------------------------------------------------- input

  private overBack(p: Phaser.Input.Pointer): boolean {
    return Math.abs(p.x - BACK.x) <= BACK.w / 2 && Math.abs(p.y - BACK.y) <= BACK.h / 2;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.leaving || this.press) return;
    this.press = { id: p.id, x: p.x, y: p.y, scroll: this.cameras.main.scrollX, dragging: false, onBack: this.overBack(p), onValley: this.overValley(p), onWorlds: this.overWorlds(p) };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const s = this.press;
    if (!s || s.id !== p.id || !p.isDown) return;
    if (Math.hypot(p.x - s.x, p.y - s.y) > MAP_TAP_SLOP) s.dragging = true;
    if (!s.dragging || s.onBack || s.onValley || s.onWorlds) return;
    this.cameras.main.scrollX = clampScroll(s.scroll - (p.x - s.x), mapWorldWidth(this.nodes), this.scale.width);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const s = this.press;
    if (!s || s.id !== p.id) return;
    this.press = null;
    if (this.leaving || s.dragging) return;
    if (s.onBack && this.overBack(p)) {
      void this.goBack();
      return;
    }
    if (s.onValley && this.overValley(p)) {
      this.leaving = true;
      audioBus.play('button');
      this.scene.start('Valley', { save: this.saved });
      return;
    }
    if (s.onWorlds && this.overWorlds(p)) {
      this.leaving = true;
      audioBus.play('button');
      this.scene.start('Worlds', { save: this.saved });
      return;
    }
    const hit = this.nodes.find((n) => {
      const half = Math.max(n.size, 110) / 2;
      return Math.abs(p.worldX - n.x) <= half && Math.abs(p.worldY - n.y) <= half;
    });
    if (hit) this.tapNode(hit);
  }

  private onCancel(): void {
    this.press = null;
  }

  private tapNode(node: MapNode): void {
    const view = this.nodeViews.get(node.level);
    audioBus.play('button');
    if (node.state === 'current') {
      this.leaving = true;
      if (view) this.tweens.add({ targets: view, scale: 1.15, duration: 90, yoyo: true });
      this.time.delayedCall(180, () => this.scene.start('Board', { save: this.saved, startFight: true }));
      return;
    }
    if (!view) return;
    this.tweens.killTweensOf(view);
    view.setAngle(0).setScale(1);
    this.tweens.add({ targets: view, angle: { from: -7, to: 7 }, scale: 1.08, duration: 90, yoyo: true, repeat: 2, onComplete: () => view.setAngle(0).setScale(1) });
  }

  /** Back to the board with this player's save (the map never changes it). */
  private async goBack(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    audioBus.play('button');
    this.scene.start('Board', { save: this.saved });
  }
}
