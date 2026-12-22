import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { clearLogs, shareLog } from '../../platform/diagnostics';
import { resultText } from '../../platform/logShare';
import { playLog } from '../../platform/recorder';
import { HOLD_MS, holdProgress } from '../../save/debugTaps';
import { screenReport, type PlayerReport } from '../../save/playLog';
import type { SaveStore } from '../../save/saveStore';
import { WORLD_H } from '../feel';

const BTN_H = 100;
const BUTTON_Y = 1120;
const LIST_BOTTOM = 1000;
const INK = '#4e342e';
const FONT = 'Arial, sans-serif';
const CLEAR_W = 460;

/** '2026-12-22' as 'Tue Dec 22'. */
function shortDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12).toDateString().slice(0, 10);
}

/**
 * The grown-up screen (opened by holding the version tag on the title screen for 3 seconds; kids never see it): how
 * long each player has played and how far they have got, with Share log, Clear log (hold) and Close.
 */
export class GrownUpScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private holdBar!: Phaser.GameObjects.Rectangle;
  private holdStart: number | null = null;
  private message = '';

  constructor() {
    super('GrownUp');
  }

  create(): void {
    setSafe(false);
    this.holdStart = null;
    const data = this.registry.get('data') as GameData;
    const store = this.registry.get('saveStore') as SaveStore;
    const w = this.scale.width;
    this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0xfff3d6);
    this.text(w / 2, 60, 'Play time and progress', 52, true).setOrigin(0.5);

    void playLog.flush();
    const ids = store.profiles().players.map((p) => p.id);
    const reports = screenReport(playLog.data(), ids, Date.now(), data);
    if (reports.length === 0) this.text(w / 2, 400, 'No players yet.', 38).setOrigin(0.5);
    const colW = Math.min(640, (w - 60) / Math.max(1, reports.length));
    const left = w / 2 - (colW * reports.length) / 2;
    reports.forEach((r, i) => this.column(left + i * colW + 20, colW - 40, r));

    this.status = this.text(w / 2, 1038, this.message, 32).setOrigin(0.5);
    this.message = '';
    this.buildButtons(w);
    const restart = (): void => void this.scene.restart();
    this.scale.on('resize', restart);
    this.events.once('shutdown', () => this.scale.off('resize', restart));
  }

  private text(x: number, y: number, content: string, size: number, bold = false, wrap = 0): Phaser.GameObjects.Text {
    const style: Phaser.Types.GameObjects.Text.TextStyle = { fontFamily: FONT, fontSize: `${size}px`, color: INK };
    if (bold) style.fontStyle = 'bold';
    if (wrap > 0) style.wordWrap = { width: wrap };
    return this.add.text(x, y, content, style);
  }

  /** One player's numbers, top to bottom. */
  private column(x: number, width: number, r: PlayerReport): void {
    let y = 125;
    const line = (content: string, size: number, bold = false, gap = 6): void => {
      const t = this.text(x, y, content, size, bold, width);
      if (y + t.height > LIST_BOTTOM) t.destroy();
      y += t.height + gap;
    };
    line(r.title, 44, true, 12);
    line(`Total played: ${r.total}`, 32);
    line(`Today: ${r.today}`, 32, false, 22);
    line('Last 7 days', 32, true, 8);
    for (const day of r.days) {
      this.text(x, y, shortDay(day.date), 28);
      this.text(x + Math.min(width, 380), y, day.text, 28).setOrigin(1, 0);
      y += 36;
    }
    y += 18;
    line('Milestones', 32, true, 8);
    line(`Creatures found: ${r.found}`, 28);
    if (r.milestones.length === 0) line('Nothing else yet.', 28);
    for (const m of r.milestones) line(m, 28);
  }

  private button(x: number, w: number, label: string, fill: number): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, BUTTON_Y, w, BTN_H, fill).setStrokeStyle(6, 0x8d5a3b);
    this.text(x, BUTTON_Y, label, 36, true).setOrigin(0.5);
    r.setInteractive({ useHandCursor: true });
    return r;
  }

  private buildButtons(w: number): void {
    const share = this.button(w / 2 - 500, 360, 'Share log', 0xffcc80);
    // On release, and only of a press that began here: the iPad opens the share sheet only from a finished tap.
    let pressed = false;
    share.on('pointerdown', () => (pressed = true));
    share.on('pointerout', () => (pressed = false));
    share.on('pointerup', () => {
      if (!pressed) return;
      pressed = false;
      void shareLog().then((result) => {
        if (this.scene.isActive()) this.status.setText(resultText(result));
      });
    });

    const clear = this.button(w / 2, CLEAR_W, 'Clear log (hold)', 0xef9a9a);
    this.holdBar = this.add.rectangle(w / 2 - CLEAR_W / 2, BUTTON_Y + BTN_H / 2 - 8, 0, 14, 0xb71c1c).setOrigin(0, 0.5);
    clear.on('pointerdown', () => (this.holdStart = this.time.now));
    const stop = (): void => {
      this.holdStart = null;
      this.holdBar.width = 0;
    };
    clear.on('pointerup', stop);
    clear.on('pointerout', stop);

    this.button(w / 2 + 500, 360, 'Close', 0xb3e5fc).on('pointerdown', () => this.scene.start('Title'));
  }

  update(): void {
    if (this.holdStart === null) return;
    const p = holdProgress(this.holdStart, this.time.now, HOLD_MS);
    this.holdBar.width = CLEAR_W * p;
    if (p >= 1) {
      this.holdStart = null;
      void clearLogs().then(() => {
        if (!this.scene.isActive()) return;
        this.message = 'Log cleared.';
        this.scene.restart();
      });
    }
  }
}
