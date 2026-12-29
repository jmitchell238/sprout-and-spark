import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import { worldProgress, type WorldProgress } from '../../save/achievements';
import { visit } from '../../save/places';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { audioBus } from '../../audio/audio';
import { creatureTexture, makeBackground, makeUiImage, preloadWorldArt } from '../art';
import { INK, makeCreatureArt, makeStar } from '../draw';
import { WORLD_H } from '../feel';

const BACK = { x: 110, y: 110, r: 74 };
const COLS = 4;
/** The strip under a world's picture that opens its achievements; a touch target, so never lower. */
const STRIP_H = 110;
const TOP = 210;

interface Tap {
  x: number;
  y: number;
  w: number;
  h: number;
  run: () => void;
}

/**
 * Every world he has reached, and what is left to do in each (James, 2026-12-29). A tap on a world's picture goes there;
 * a tap on the strip under it shows its achievements: each character found of all, its crown, and the giants. Pictures and
 * numbers only.
 */
export class WorldsScene extends Phaser.Scene {
  private saved: SaveData = defaultSave();
  private shown: number | null = null;
  private taps: Tap[] = [];
  private leaving = false;

  constructor() {
    super('Worlds');
  }

  init(data: { save?: SaveData; shown?: number }): void {
    this.saved = data?.save ?? defaultSave();
    this.shown = data?.shown ?? null;
  }

  preload(): void {
    for (let world = 2; world <= this.saved.worldsSeen; world++) preloadWorldArt(this, world);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Map');
    this.leaving = false;
    this.taps = [];
    const w = this.scale.width;
    const data = this.registry.get('data') as GameData;
    this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0xfff3d6);
    const world = this.shown ?? this.saved.world;
    makeBackground(this, backgroundFor(worldView(data, world), 'map'), w, WORLD_H)?.setAlpha(0.45);
    if (this.shown === null) this.drawWorlds(data);
    else this.drawAchievements(data, this.shown);
    this.drawBack();
    this.input.on('pointerup', this.onUp, this);
    const redraw = (): void => {
      this.scene.restart({ save: this.saved, shown: this.shown ?? undefined });
    };
    this.scale.on('resize', redraw);
    this.events.once('shutdown', () => {
      this.input.off('pointerup', this.onUp, this);
      this.scale.off('resize', redraw);
    });
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.leaving) return;
    const hit = this.taps.find((t) => Math.abs(p.x - t.x) <= t.w / 2 && Math.abs(p.y - t.y) <= t.h / 2);
    if (!hit) return;
    audioBus.play('button');
    hit.run();
  }

  private drawBack(): void {
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1).fillTriangle(-38, 0, 8, -40, 8, 40).fillRect(0, -16, 38, 32);
    this.add.container(BACK.x, BACK.y, [this.add.circle(0, 0, BACK.r, 0xffe0b2).setStrokeStyle(8, 0xffb74d), arrow]);
    this.taps.unshift({
      x: BACK.x,
      y: BACK.y,
      w: BACK.r * 2 + 20,
      h: BACK.r * 2 + 20,
      run: () => {
        if (this.shown !== null) {
          this.scene.restart({ save: this.saved });
          return;
        }
        this.leaving = true;
        this.scene.start('Map', { save: this.saved });
      },
    });
  }

  private label(x: number, y: number, text: string, size: number): Phaser.GameObjects.Text {
    return this.add.text(x, y, text, { fontFamily: 'Arial, sans-serif', fontSize: `${size}px`, color: '#5d4037', fontStyle: 'bold' }).setOrigin(0.5);
  }

  private bar(x: number, y: number, w: number, percent: number): void {
    this.add.rectangle(x, y, w, 22, 0xd7ccc8).setStrokeStyle(4, INK);
    if (percent > 0) this.add.rectangle(x - w / 2, y, (w * percent) / 100, 22, percent === 100 ? 0xffc107 : 0x66bb6a).setOrigin(0, 0.5);
  }

  private crown(x: number, y: number, size: number, won: boolean): void {
    const art = makeUiImage(this, 'crown', size, size * 0.8);
    if (art) {
      art.setPosition(x, y);
      if (!won) art.setTint(0x757575).setAlpha(0.35);
    } else makeStar(this, size / 2).setPosition(x, y).setAlpha(won ? 1 : 0.25);
  }

  private drawWorlds(data: GameData): void {
    const w = this.scale.width;
    const count = this.saved.worldsSeen;
    const rows = Math.ceil(count / COLS);
    const cellW = (w - 60) / COLS;
    const cellH = Math.min(360, (WORLD_H - TOP) / rows);
    const cardW = Math.min(420, cellW - 24);
    const cardH = cellH - 20;
    const pictureH = cardH - STRIP_H;
    for (let i = 0; i < count; i++) {
      const world = i + 1;
      const inRow = Math.min(COLS, count - Math.floor(i / COLS) * COLS);
      const x = w / 2 + ((i % COLS) - (inRow - 1) / 2) * cellW;
      const y = TOP + Math.floor(i / COLS) * cellH + cardH / 2;
      const view = worldView(data, world);
      const progress = worldProgress(this.saved, data, world);
      const here = world === this.saved.world;
      this.add.rectangle(x, y, cardW, cardH, 0xfff8e6).setStrokeStyle(here ? 16 : 8, here ? 0xffc107 : 0x8d5a3b);
      const pictureY = y - cardH / 2 + pictureH / 2;
      const key = `bg:${backgroundFor(view, 'map')}`;
      if (this.textures.exists(key)) {
        const img = this.add.image(x, pictureY, key);
        // Fill the frame, cut to shape, keeping the picture's proportions.
        const scale = Math.max((cardW - 16) / img.width, (pictureH - 12) / img.height);
        const cropW = (cardW - 16) / scale;
        const cropH = (pictureH - 12) / scale;
        img.setCrop((img.width - cropW) / 2, (img.height - cropH) / 2, cropW, cropH).setScale(scale);
      }
      const giant = creatureTexture(view.secret.unlock, view.elements.maxLevel, this);
      if (giant) this.add.image(x, pictureY, giant).setDisplaySize(pictureH * 0.85, pictureH * 0.85);
      if (progress.percent === 100) makeStar(this, Math.min(54, pictureH * 0.3)).setPosition(x + cardW / 2 - 54, pictureY - pictureH / 2 + 54);
      const stripY = y + cardH / 2 - STRIP_H / 2;
      this.label(x - cardW / 2 + 80, stripY - 14, `${progress.percent}%`, 46);
      this.crown(x + 24, stripY - 16, 62, progress.kinds.every((k) => k.crowned));
      this.label(x + cardW / 2 - 70, stripY - 14, `${progress.kinds.filter((k) => k.crowned).length}/${progress.kinds.length}`, 40);
      this.bar(x, stripY + 30, cardW - 44, progress.percent);
      this.taps.push({ x, y: pictureY, w: cardW, h: pictureH, run: () => this.travel(data, world) });
      this.taps.push({ x, y: stripY, w: cardW, h: STRIP_H, run: () => this.scene.restart({ save: this.saved, shown: world }) });
    }
  }

  private drawAchievements(data: GameData, world: number): void {
    const w = this.scale.width;
    const view = worldView(data, world);
    const progress: WorldProgress = worldProgress(this.saved, data, world);
    const giant = creatureTexture(view.secret.unlock, view.elements.maxLevel, this);
    if (giant) this.add.image(w / 2 - 330, 110, giant).setDisplaySize(170, 170);
    this.label(w / 2, 90, `${progress.percent}%`, 84);
    this.bar(w / 2, 165, 420, progress.percent);
    if (progress.percent === 100) makeStar(this, 70).setPosition(w / 2 + 300, 110);
    else this.label(w / 2 + 320, 110, `${progress.done}/${progress.total}`, 48);

    const perRow = 5;
    const cellW = Math.min(300, (w - 80) / perRow);
    const rows = Math.ceil(progress.kinds.length / perRow);
    const cellH = Math.min(330, 680 / rows);
    progress.kinds.forEach((kind, i) => {
      const inRow = Math.min(perRow, progress.kinds.length - Math.floor(i / perRow) * perRow);
      const x = w / 2 + ((i % perRow) - (inRow - 1) / 2) * cellW;
      const y = 230 + Math.floor(i / perRow) * cellH + cellH / 2;
      const done = kind.found === kind.total && kind.crowned;
      this.add.rectangle(x, y, cellW - 18, cellH - 18, done ? 0xfff1b8 : 0xfff8e6).setStrokeStyle(8, done ? 0xffb300 : 0x8d5a3b);
      const art = makeCreatureArt(this, view, kind.kind, view.elements.maxLevel, cellH * 0.2, { plain: true, badge: false }).setPosition(x, y - cellH * 0.13);
      if (kind.found === 0) art.setAlpha(0.3);
      this.label(x - cellW * 0.17, y + cellH * 0.28, `${kind.found}/${kind.total}`, 40);
      this.crown(x + cellW * 0.22, y + cellH * 0.27, 72, kind.crowned);
    });

    const size = Math.min(170, (w - 120) / progress.giants.length);
    progress.giants.forEach((g, i) => {
      const x = w / 2 + (i - (progress.giants.length - 1) / 2) * size;
      const key = creatureTexture(g.id, view.elements.maxLevel, this);
      if (!key) return;
      const img = this.add.image(x, WORLD_H - 150, key).setDisplaySize(size, size);
      // A dark shape until he has made it.
      if (!g.found) img.setTint(0x3e2723).setAlpha(0.45);
    });
  }

  private travel(data: GameData, world: number): void {
    this.leaving = true;
    const next = visit(this.saved, data, world);
    if (next !== this.saved) (this.registry.get('saveStore') as SaveStore | undefined)?.save(next);
    this.scene.start('Board', { save: next });
  }
}
