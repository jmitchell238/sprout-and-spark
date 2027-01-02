import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import { audioBus } from '../../audio/audio';
import { WORLD_H } from '../feel';
import { blockVisible, clampScroll, creditsSections } from '../credits';
import { CREAM, drawCross, makeIconButton } from '../ui';
import { CLOSE_BTN } from '../settings';
import type { SettingsSceneData } from './SettingsScene';

const FONT = "'Trebuchet MS', Arial, sans-serif";
const GAP = 20;

/** Who made the songs and sounds, for the grown-ups. Opened from Settings; X goes back. Scroll by drag or wheel. */
export class CreditsScene extends Phaser.Scene {
  private back: SettingsSceneData = {};
  private layer!: Phaser.GameObjects.Container;
  private blocks: { text: Phaser.GameObjects.Text; top: number; height: number }[] = [];
  private contentHeight = 0;
  private window_ = { x: 0, y: 0, w: 0, h: 0 };
  private scroll = 0;
  private lastY: number | null = null;

  constructor() {
    super('Credits');
  }

  init(data: SettingsSceneData): void {
    this.back = data ?? {};
    this.scroll = 0;
  }

  create(): void {
    setSafe(false);
    this.layer = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.render, this);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (this.lastY = p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || this.lastY === null) return;
      this.scrollBy(this.lastY - p.worldY);
      this.lastY = p.worldY;
    });
    this.input.on('pointerup', () => (this.lastY = null));
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.scrollBy(dy));
    this.events.once('shutdown', () => this.scale.off('resize', this.render, this));
  }

  private render(): void {
    const w = this.scale.width;
    this.layer.removeAll(true);
    this.blocks = [];
    const panel = { x: 60, y: 30, w: w - 120, h: WORLD_H - 60 };
    this.window_ = { x: panel.x + 50, y: panel.y + 40, w: panel.w - 100 - CLOSE_BTN, h: panel.h - 80 };
    this.layer.add(this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0x3e2723));
    const paper = this.add.graphics();
    paper.fillStyle(CREAM, 1);
    paper.fillRoundedRect(panel.x, panel.y, panel.w, panel.h, 32);
    this.layer.add(paper);

    let top = 0;
    const add = (value: string, size: number, color: string, before: number): void => {
      top += before;
      const text = this.add.text(this.window_.x, this.window_.y + top, value, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        color,
        // Advanced wrap breaks a long web address that has no spaces.
        wordWrap: { width: this.window_.w, useAdvancedWrap: true },
      });
      this.layer.add(text);
      this.blocks.push({ text, top, height: text.height });
      top += text.height;
    };
    creditsSections().forEach((section, index) => {
      add(section.heading, 44, '#5d4037', index === 0 ? 0 : 36);
      for (const paragraph of section.paragraphs) add(paragraph, 30, '#3e2723', GAP);
    });
    this.contentHeight = top;
    const close = { x: panel.x + panel.w - CLOSE_BTN / 2 - 20, y: panel.y + CLOSE_BTN / 2 + 20, w: CLOSE_BTN, h: CLOSE_BTN };
    this.layer.add(
      makeIconButton(this, close, drawCross, () => {
        audioBus.play('button');
        this.scene.start('Settings', this.back);
      }),
    );
    this.scrollBy(0);
  }

  private scrollBy(delta: number): void {
    this.scroll = clampScroll(this.scroll + delta, this.contentHeight, this.window_.h);
    for (const block of this.blocks) {
      block.text.y = this.window_.y + block.top - this.scroll;
      block.text.setVisible(blockVisible(block.top, block.height, this.scroll, this.window_.h));
    }
  }
}
