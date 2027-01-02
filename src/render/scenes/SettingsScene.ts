import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import type { SaveStore } from '../../save/saveStore';
import { settingsNow, toggleSetting, type SettingName } from '../../save/settings';
import { defaultSave, type SaveData } from '../../save/types';
import { fitBackground, makeBackground, makeUiSlice, preloadWorldArt } from '../art';
import { WORLD_H } from '../feel';
import { settingsLayout } from '../settings';
import { CREAM, drawCross, drawFaces, drawInfo, drawNote, drawSlashBadge, drawSpeaker, drawTickBadge, makeIconButton, type IconDraw } from '../ui';
import { audioBus } from '../../audio/audio';

const FRAME_MARGIN = 120;
const FRAME_SCALE = 0.6;
const BADGE_R = 46;

export interface SettingsSceneData {
  /** Where to go back to on close. The board needs the save it was showing. */
  from?: 'Title' | 'Board';
  save?: SaveData;
}

/**
 * Settings: a wordless wooden panel with three big round buttons. Faces = switch player (the title screen); speaker =
 * sound on/off; note = music on/off (green tick = on, red slash = off). The switches are stored in src/save/settings.ts.
 * X closes it; the "i" opens the credits.
 */
export class SettingsScene extends Phaser.Scene {
  private from: 'Title' | 'Board' = 'Title';
  private saved: SaveData = defaultSave();
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private layer!: Phaser.GameObjects.Container;
  private leaving = false;

  constructor() {
    super('Settings');
  }

  init(data: SettingsSceneData): void {
    this.from = data?.from === 'Board' ? 'Board' : 'Title';
    this.saved = data?.save ?? defaultSave();
  }

  preload(): void {
    if (this.from === 'Board') preloadWorldArt(this, this.saved.world);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Settings');
    this.leaving = false;
    this.background = this.add.rectangle(0, 0, 10, 10, 0xfff3d6);
    this.paintedBg = makeBackground(this, this.from === 'Board' ? backgroundFor(worldView(this.registry.get('data') as GameData, this.saved.world), 'board') : 'title', this.scale.width, WORLD_H);
    this.layer = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.render, this));
  }

  private render(): void {
    const w = this.scale.width;
    const l = settingsLayout(w);
    this.layer.removeAll(true);
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_H);
    this.layer.add(this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0x3e2723, 0.55));
    const p = l.panel;
    const paper = this.add.graphics();
    paper.fillStyle(CREAM, 1);
    paper.fillRoundedRect(p.x - p.w / 2 + 40, p.y - p.h / 2 + 40, p.w - 80, p.h - 80, 28);
    this.layer.add(paper);
    const frame = makeUiSlice(this, 'frame', p.w, p.h, { x: FRAME_MARGIN, y: FRAME_MARGIN }, FRAME_SCALE);
    if (frame) {
      frame.setPosition(p.x, p.y);
      this.layer.add(frame);
    } else {
      this.layer.add(this.add.rectangle(p.x, p.y, p.w, p.h).setStrokeStyle(20, 0x8d5a3b));
    }
    this.layer.add(makeIconButton(this, l.faces, drawFaces, () => void this.switchPlayer(), 0.3));
    this.toggle(l.sound, drawSpeaker, 'sound');
    this.toggle(l.music, drawNote, 'music');
    this.layer.add(makeIconButton(this, l.close, drawCross, () => void this.close()));
    this.layer.add(makeIconButton(this, l.credits, drawInfo, () => this.scene.start('Credits', { from: this.from, save: this.saved })));
  }

  /** A switch button: the icon, with a green tick badge when on, or a red slash badge and a dimmed icon when off. */
  private toggle(r: { x: number; y: number; w: number; h: number }, icon: IconDraw, name: SettingName): void {
    const on = settingsNow()[name];
    const btn = makeIconButton(this, r, icon, () => {
      toggleSetting(name);
      this.render();
    }, 0.3);
    if (!on) btn.setAlpha(0.7);
    const badge = this.add.graphics();
    (on ? drawTickBadge : drawSlashBadge)(badge, BADGE_R);
    badge.setPosition(r.x + r.w * 0.36, r.y + r.w * 0.36);
    this.layer.add([btn, badge]);
  }

  /** The faces icon: back to the title screen, where the players are. */
  private async switchPlayer(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    const store = this.registry.get('saveStore') as SaveStore | undefined;
    await store?.flush();
    this.scene.start('Title');
  }

  private async close(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    if (this.from === 'Board') {
      await (this.registry.get('saveStore') as SaveStore | undefined)?.flush();
      this.scene.start('Board', { save: this.saved });
    } else {
      this.scene.start('Title');
    }
  }
}
