import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import { bigHatch, buddyFor } from '../../save/hatch';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { holdProgress, HOLD_MS } from '../../save/debugTaps';
import { audioBus } from '../../audio/audio';
import { fitBackground, makeBackground, makeUiImage, preloadWorldArt } from '../art';
import { INK, SWORD_ART, makeSwordArt } from '../draw';
import { WORLD_H } from '../feel';
import { drawCracks, makeBuddy, makeRainbowEgg, RAINBOW_H, RAINBOW_W } from '../hatchArt';

const EGG_H = 560;
const EGG_Y = 520;
const PRIZE_Y = 1010;
/** The page's frost over the new world, thinner as the egg cracks. */
const FROST = 0.45;
const BABY_H = 420;

/**
 * The Big Hatch. The new world waits behind frost, the rainbow egg in front of it, and under it what he gets: the baby
 * giant, a sword x2, a bigger first board. Only holding the egg for HOLD_MS cracks it; the arrow goes back and nothing has
 * changed. The new save is on the device before the show starts, so closing the game at any moment is safe.
 */
export class HatchScene extends Phaser.Scene {
  private data_!: GameData;
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  private next!: SaveData;
  private background: Phaser.GameObjects.Image | null = null;
  private frost!: Phaser.GameObjects.Rectangle;
  private egg!: Phaser.GameObjects.Container;
  private cracks!: Phaser.GameObjects.Graphics;
  private page!: Phaser.GameObjects.Container;
  private back!: Phaser.GameObjects.Container;
  private holdStart: number | null = null;
  private shown = 0;
  private state: 'waiting' | 'saving' | 'show' | 'leaving' = 'waiting';

  constructor() {
    super('Hatch');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  preload(): void {
    preloadWorldArt(this, this.saved.world + 1);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Map');
    this.data_ = worldView(this.registry.get('data') as GameData, this.saved.world);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    this.holdStart = null;
    this.shown = 0;
    this.state = 'waiting';
    const next = bigHatch(this.saved, this.data_);
    if (!next) {
      this.scene.start('Board', { save: this.saved });
      return;
    }
    this.next = next;
    const w = this.scale.width;
    this.add.rectangle(w / 2, WORLD_H / 2, w * 2, WORLD_H, 0xb3e5fc);
    this.background = makeBackground(this, backgroundFor(worldView(this.data_, next.world), 'board'), w, WORLD_H);
    this.frost = this.add.rectangle(w / 2, WORLD_H / 2, w * 2, WORLD_H, 0xe3f2fd, FROST);
    this.page = this.add.container(w / 2, 0);
    this.buildEgg();
    this.buildPrizes();
    this.buildBack();
    const release = (): void => void (this.holdStart = null);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('gameout', release);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private onResize(): void {
    const w = this.scale.width;
    if (this.background) fitBackground(this.background, w, WORLD_H);
    this.frost.setPosition(w / 2, WORLD_H / 2);
    this.page.setX(w / 2);
  }

  private buildEgg(): void {
    const k = EGG_H / RAINBOW_H;
    const shadow = this.add.ellipse(0, EGG_Y + EGG_H * 0.48, RAINBOW_W * k * 0.9, 60, 0x37474f, 0.25);
    this.cracks = this.add.graphics();
    this.egg = this.add.container(0, EGG_Y, [this.add.container(0, 0, [makeRainbowEgg(this)]).setScale(k), this.cracks]);
    this.egg.setSize(RAINBOW_W * k, EGG_H).setInteractive({ useHandCursor: true });
    this.egg.on('pointerdown', () => {
      if (this.state !== 'waiting') return;
      audioBus.play('tap');
      this.holdStart = this.time.now;
    });
    this.egg.on('pointerout', () => (this.holdStart = null));
    this.page.add([shadow, this.egg]);
  }

  /** What he gets, as pictures on cream plates. */
  private buildPrizes(): void {
    const board = worldView(this.data_, this.next.world).board.start;
    const strength = this.data_.worlds[this.next.world - 1]!.strength;
    const times = Math.round((strength / this.data_.worlds[this.saved.world - 1]!.strength) * 10) / 10;
    const plates: Phaser.GameObjects.GameObject[][] = [
      [makeBuddy(this, this.data_.full, buddyFor(this.data_, this.saved.world), 210).setPosition(0, 95)],
      [makeSwordArt(this).setScale(150 / SWORD_ART).setPosition(-55, 0), this.text(62, 0, `x${times}`, 76)],
      [this.grid(board.cols, board.rows)],
    ];
    plates.forEach((things, i) => {
      const plate = this.add.graphics();
      plate.fillStyle(0xfff8e6).lineStyle(9, 0x8d5a3b);
      plate.fillRoundedRect(-140, -115, 280, 230, 40).strokeRoundedRect(-140, -115, 280, 230, 40);
      this.page.add(this.add.container((i - 1) * 320, PRIZE_Y, [plate, ...things]));
    });
  }

  private text(x: number, y: number, text: string, px: number): Phaser.GameObjects.Text {
    return this.add.text(x, y, text, { fontFamily: 'Arial, sans-serif', fontSize: `${px}px`, fontStyle: 'bold', color: '#5d4037' }).setOrigin(0.5);
  }

  private grid(cols: number, rows: number): Phaser.GameObjects.Container {
    const box = this.add.container(0, 0);
    const cell = 170 / Math.max(cols, rows);
    const name = worldView(this.data_, this.next.world);
    const tile = this.data_.worlds[name.world - 1]!.ui.tile ?? 'tile';
    for (let i = 0; i < cols * rows; i++) {
      const [x, y] = [((i % cols) - (cols - 1) / 2) * cell, (Math.floor(i / cols) - (rows - 1) / 2) * cell];
      const image = makeUiImage(this, tile, cell - 4, cell - 4);
      box.add(image ? image.setPosition(x, y) : this.add.rectangle(x, y, cell - 6, cell - 6, 0x4fc3f7));
    }
    return box;
  }

  private buildBack(): void {
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1);
    arrow.fillTriangle(-38, 0, 8, -40, 8, 40);
    arrow.fillRect(0, -16, 38, 32);
    this.back = this.add.container(110, 110, [this.add.circle(0, 0, 74, 0xffe0b2).setStrokeStyle(8, 0xffb74d), arrow]);
    this.back.setSize(160, 160).setInteractive({ useHandCursor: true });
    this.back.on('pointerdown', () => {
      if (this.state !== 'waiting') return;
      this.state = 'leaving';
      audioBus.play('button');
      this.scene.start('Board', { save: this.saved });
    });
  }

  update(time: number, delta: number): void {
    if (this.state !== 'waiting' || !this.egg) return;
    const p = holdProgress(this.holdStart, time, HOLD_MS);
    // Let go too soon: the cracks close again.
    this.shown = this.holdStart === null ? Math.max(0, this.shown - delta / 300) : p;
    if (Math.floor(this.shown * 4) > Math.floor((this.shown - delta / HOLD_MS) * 4) && this.holdStart !== null) audioBus.play('tap');
    drawCracks(this.cracks, (RAINBOW_W * EGG_H) / RAINBOW_H, EGG_H, this.shown);
    this.egg.setAngle(Math.sin(time / 28) * 5 * this.shown);
    this.frost.setAlpha(1 - this.shown * 0.5);
    if (p >= 1) void this.hatch();
  }

  /** The new save first, then the show. When it cannot be written nothing happens: the egg just closes. */
  private async hatch(): Promise<void> {
    this.state = 'saving';
    this.holdStart = null;
    const kept = this.store ? await this.store.hatch(this.saved, this.next) : true;
    if (!this.scene.isActive()) return;
    if (!kept) {
      this.state = 'waiting';
      audioBus.play('nope');
      return;
    }
    this.state = 'show';
    this.show();
  }

  /** The egg bursts, the baby giant jumps out into the clear new world, and the board opens. A tap goes there at once. */
  private show(): void {
    const w = this.scale.width;
    audioBus.play('hatch');
    audioBus.play('champion');
    this.back.setVisible(false);
    const { x } = this.page;
    const flash = this.add.rectangle(w / 2, WORLD_H / 2, w * 2, WORLD_H, 0xffffff);
    this.tweens.add({ targets: flash, alpha: 0, duration: 700 });
    this.page.setVisible(false);
    this.tweens.add({ targets: this.frost, alpha: 0, duration: 1200 });
    const colors = [0xff5c5c, 0xffa03c, 0xffdd46, 0x6ed66e, 0x4ab2ff, 0x9676f5, 0xf678c8];
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2;
      const far = 330 + (i % 4) * 130;
      const bit = this.add.star(x, EGG_Y, 5, 14, 34, colors[i % colors.length]!).setStrokeStyle(4, 0xffffff);
      this.tweens.add({ targets: bit, x: x + Math.cos(angle) * far, y: EGG_Y + Math.sin(angle) * far * 0.8, angle: 300, alpha: 0, duration: 1100 + (i % 3) * 250, ease: 'Quad.Out', onComplete: () => bit.destroy() });
    }
    const baby = makeBuddy(this, this.data_.full, buddyFor(this.data_, this.saved.world), BABY_H).setPosition(x, EGG_Y + 120).setScale(0.2);
    this.tweens.add({ targets: baby, scale: 1, duration: 500, ease: 'Back.Out' });
    // Up out of the shell, down on the snow, two happy hops and a roar.
    this.tweens.add({ targets: baby, y: EGG_Y - 60, duration: 420, ease: 'Quad.Out', onComplete: () => this.tweens.add({ targets: baby, y: 940, duration: 480, ease: 'Bounce.Out', onComplete: () => this.hops(baby) }) });
    this.time.delayedCall(4600, () => this.arrive());
    this.time.delayedCall(500, () => this.input.once('pointerdown', () => this.arrive()));
  }

  private hops(baby: Phaser.GameObjects.Container): void {
    audioBus.play('roar');
    this.tweens.add({ targets: baby, y: '-=90', scaleX: 0.94, scaleY: 1.07, duration: 230, yoyo: true, repeat: 2, repeatDelay: 260, ease: 'Quad.Out' });
  }

  private arrive(): void {
    if (this.state !== 'show') return;
    this.state = 'leaving';
    this.cameras.main.fadeOut(260, 255, 255, 255);
    this.time.delayedCall(280, () => this.scene.start('Board', { save: this.next }));
  }
}
