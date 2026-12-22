import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { worldDef, worldView } from '../../data/worlds';
import type { Player } from '../../save/profiles';
import type { SaveStore } from '../../save/saveStore';
import { addCoins, addLuckyEggs, fillBoard, finishAllRequests, giantBossTest, giftAgain, placeMegaTest, placeSecretPair, rainbowEggTest, resetSave, setFightLevel, setWorld, unlockBook } from '../../save/debug';
import { holdProgress, HOLD_MS } from '../../save/debugTaps';
import { defaultSave, type SaveData } from '../../save/types';
import { WORLD_H } from '../feel';
import { playLog } from '../../platform/recorder';

const BTN_H = 110;
const PITCH = 135;
const FIRST_Y = 190;
const INK = '#4e342e';

/**
 * The grown-up's debug menu (opened by five quick taps on the version tag on the title screen; kids never see it).
 * Plain text labels, since it is for a parent. Every change goes through the save store for the current player.
 * Reset needs a hold of about 1.5 s so it cannot be tapped by accident.
 */
export class DebugScene extends Phaser.Scene {
  /** Everything, as world 1 sees it; `view` is the current player's world. */
  private base!: GameData;
  private worldText!: Phaser.GameObjects.Text;
  private store!: SaveStore;
  private player: Player | null = null;
  private save: SaveData = defaultSave();
  private status!: Phaser.GameObjects.Text;
  private fightText!: Phaser.GameObjects.Text;
  private elementText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private holdBar!: Phaser.GameObjects.Rectangle;
  private holdStart: number | null = null;
  private fillElement = 0;
  private fillLevel = 1;
  private leaving = false;
  private ready = false;

  constructor() {
    super('Debug');
  }

  create(): void {
    setSafe(false);
    this.base = this.registry.get('data') as GameData;
    this.store = this.registry.get('saveStore') as SaveStore;
    this.leaving = false;
    this.ready = false;
    this.holdStart = null;
    this.fillElement = 0;
    this.fillLevel = 1;
    const profiles = this.store.profiles();
    this.player = profiles.players.find((p) => p.id === profiles.current) ?? profiles.players[0] ?? null;
    const w = this.scale.width;
    this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0xfff3d6);
    this.add.text(w / 2, 60, 'Grown-up tools', { fontFamily: 'Arial, sans-serif', fontSize: '52px', fontStyle: 'bold', color: INK }).setOrigin(0.5);
    this.status = this.add.text(w / 2, 125, '', { fontFamily: 'Arial, sans-serif', fontSize: '34px', color: INK }).setOrigin(0.5);
    this.buildButtons(w);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
    if (!this.player) {
      this.status.setText('No player yet. Close, then tap Play once.');
      return;
    }
    void this.store.select(this.player.id).then((save) => {
      if (!save) return;
      this.save = save;
      this.ready = true;
      this.refresh();
    });
  }

  private get data_(): GameData {
    return worldView(this.base, this.save.world);
  }

  private onResize(): void {
    this.scene.restart();
  }

  // ---------------------------------------------------------------- building

  private label(x: number, y: number, text: string): Phaser.GameObjects.Text {
    return this.add.text(x, y, text, { fontFamily: 'Arial, sans-serif', fontSize: '38px', fontStyle: 'bold', color: INK }).setOrigin(0, 0.5);
  }

  private button(x: number, y: number, w: number, text: string, onTap: () => void, fill = 0xffcc80, always = false): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, y, w, BTN_H, fill).setStrokeStyle(6, 0x8d5a3b);
    this.add.text(x, y, text, { fontFamily: 'Arial, sans-serif', fontSize: '38px', fontStyle: 'bold', color: INK }).setOrigin(0.5);
    r.setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => {
      if ((always || this.ready) && !this.leaving) onTap();
    });
    return r;
  }

  private row(n: number): number {
    return FIRST_Y + n * PITCH;
  }

  private buildButtons(w: number): void {
    const left = Math.max(60, w / 2 - 700);
    const bx = (i: number): number => left + 420 + i * 190; // button column positions
    const maxLevel = this.data_.elements.maxLevel;
    // Every world has four elements.
    const count = this.data_.elements.elements.length;

    this.label(left, this.row(0), 'Coins');
    this.button(bx(0), this.row(0), 170, '+100', () => this.apply(addCoins(this.save, 100)));
    this.button(bx(1), this.row(0), 170, '+1000', () => this.apply(addCoins(this.save, 1000)));

    this.label(left, this.row(1), 'Lucky eggs');
    this.button(bx(0), this.row(1), 170, '+5', () => this.apply(addLuckyEggs(this.save, 5)));

    this.button(bx(2) + 20, this.row(1), 360, 'Secret test', () => this.apply(placeSecretPair(this.save, this.data_)), 0xce93d8);

    this.button(bx(2) + 400, this.row(1), 340, 'Mega test', () => this.apply(placeMegaTest(this.save, this.data_)), 0xce93d8);

    this.label(left, this.row(2), 'Fight level');
    this.button(bx(0), this.row(2), 110, '-', () => this.apply(setFightLevel(this.save, this.save.fightLevel - 1)));
    this.fightText = this.add.text(bx(1) - 40, this.row(2), '', { fontFamily: 'Arial, sans-serif', fontSize: '44px', fontStyle: 'bold', color: INK }).setOrigin(0.5);
    this.button(bx(2) - 80, this.row(2), 110, '+', () => this.apply(setFightLevel(this.save, this.save.fightLevel + 1)));
    this.button(bx(3) - 80, this.row(2), 170, '+10', () => this.apply(setFightLevel(this.save, this.save.fightLevel + 10)));

    this.button(bx(3) + 200, this.row(2), 320, 'Giant boss', () => this.apply(giantBossTest(this.save, this.data_)), 0xce93d8);

    this.label(left, this.row(3), 'Collection book');
    this.button(bx(1) + 40, this.row(3), 560, 'Unlock the whole book', () => this.apply(unlockBook(this.save, this.data_)));

    this.button(bx(2) + 400, this.row(3), 340, 'Gift again', () => this.apply(giftAgain(this.save)));

    this.label(left, this.row(4), 'Fill the board');
    this.button(bx(0) + 20, this.row(4), 210, '', () => {
      this.fillElement = (this.fillElement + 1) % count;
      this.refresh();
    });
    this.elementText = this.add.text(bx(0) + 20, this.row(4), '', { fontFamily: 'Arial, sans-serif', fontSize: '38px', fontStyle: 'bold', color: INK }).setOrigin(0.5);
    this.button(bx(1) + 70, this.row(4), 110, 'Lv-', () => {
      this.fillLevel = Math.max(1, this.fillLevel - 1);
      this.refresh();
    });
    this.levelText = this.add.text(bx(2) - 10, this.row(4), '', { fontFamily: 'Arial, sans-serif', fontSize: '44px', fontStyle: 'bold', color: INK }).setOrigin(0.5);
    this.button(bx(2) + 90, this.row(4), 110, 'Lv+', () => {
      this.fillLevel = Math.min(maxLevel, this.fillLevel + 1);
      this.refresh();
    });
    this.button(bx(3) + 130, this.row(4), 170, 'Fill', () => this.apply(fillBoard(this.save, this.data_, this.data_.elements.elements[this.fillElement]!.id, this.fillLevel)), 0xa5d6a7);

    this.label(left, this.row(5), 'Reset this player');
    const reset = this.button(bx(1) + 40, this.row(5), 560, `Hold ${(HOLD_MS / 1000).toFixed(1)} seconds to reset`, () => undefined, 0xef9a9a);
    this.holdBar = this.add.rectangle(bx(1) + 40 - 280, this.row(5) + BTN_H / 2 - 8, 0, 14, 0xb71c1c).setOrigin(0, 0.5);
    reset.on('pointerdown', () => {
      if (this.ready && !this.leaving) this.holdStart = this.time.now;
    });
    const stop = (): void => {
      this.holdStart = null;
      this.holdBar.width = 0;
    };
    reset.on('pointerup', stop);
    reset.on('pointerout', stop);

    this.button(bx(2) + 400, this.row(5), 340, 'Finish requests', () => this.apply(finishAllRequests(this.save, this.data_)), 0xce93d8);
    this.button(bx(2) + 400, this.row(6) + 10, 340, '', () => this.apply(setWorld(this.save, this.base, (this.save.world % this.base.worlds.length) + 1)), 0xce93d8);
    this.worldText = this.add.text(bx(2) + 400, this.row(6) + 10, 'World', { fontFamily: 'Arial, sans-serif', fontSize: '34px', fontStyle: 'bold', color: INK }).setOrigin(0.5);

    this.button(bx(0) - 230, this.row(6) + 10, 300, 'Rainbow egg', () => this.apply(rainbowEggTest(this.save, this.data_)), 0xce93d8);
    this.button(bx(0) - 230, this.row(7), 300, 'Undo hatch', () => void this.undoHatch(), 0xef9a9a);
    this.button(w / 2, this.row(6) + 10, 360, 'Close', () => void this.close(), 0xb3e5fc, true);
  }

  update(): void {
    if (this.holdStart === null) return;
    const p = holdProgress(this.holdStart, this.time.now);
    this.holdBar.width = 560 * p;
    if (p >= 1) {
      this.holdStart = null;
      this.holdBar.width = 0;
      this.apply(resetSave());
    }
  }

  // ---------------------------------------------------------------- doing

  /** Back to the game from just before the last Big Hatch. */
  private async undoHatch(): Promise<void> {
    const old = await this.store.undoHatch();
    if (!old) {
      this.status.setText('There is no Big Hatch to undo.');
      return;
    }
    this.save = old;
    this.refresh();
    this.status.setText(`Undone: back at fight level ${old.fightLevel}.`);
  }

  private apply(next: SaveData): void {
    this.save = next;
    // Marked first, so the pace log does not count it as something the child played for.
    if (this.player) playLog.toolChange(this.player.id, next);
    this.store.save(next);
    this.refresh();
  }

  private refresh(): void {
    if (!this.player) return;
    const s = this.save;
    this.status.setText(`${this.player.id} (${this.player.face})   coins ${s.coins}   lucky eggs ${s.luckyEggs}   found ${s.found.length}`);
    this.fightText.setText(String(s.fightLevel));
    this.elementText.setText(this.data_.elements.elements[this.fillElement]!.name);
    this.levelText.setText(String(this.fillLevel));
    this.worldText.setText(`World: ${worldDef(this.data_).name}`);
  }

  private async close(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    await this.store.flush();
    this.scene.start('Title');
  }
}
