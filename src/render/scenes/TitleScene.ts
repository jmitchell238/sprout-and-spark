import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import { detectHub, goToHub } from '../../platform/hub';
import type { GameData } from '../../data/schema';
import { PLAYER_FACES, canAddPlayer, type Player, type PlayerFace } from '../../save/profiles';
import type { SaveStore } from '../../save/saveStore';
import { PARENT_HOLD_MS, emptyRun, holdProgress, nextTap, releaseIsTap } from '../../save/debugTaps';
import { fitBackground, makeBackground, makeUiImage } from '../art';
import { FACE_ART, makeFaceArt } from '../draw';
import { WORLD_H } from '../feel';
import { startPlayer } from '../play';
import { pickLayout, titleLayout, FACE_BTN, PICK_BTN } from '../title';
import { drawCross, drawGear, drawHouse, drawPlay, makeIconButton } from '../ui';
import { audioBus } from '../../audio/audio';

/** Same ring proportions as the board's face button. */
const RING_PER_FACE = 1.22;
const RING_HOLLOW = 0.72;
const TITLE_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: "'Arial Rounded MT Bold', 'Baloo 2', 'Chalkboard SE', 'Trebuchet MS', 'Arial Black', Arial, sans-serif",
  fontSize: '168px',
  fontStyle: 'bold',
  color: '#fff1a8',
  stroke: '#6d3f1f',
  strokeThickness: 24,
  shadow: { offsetX: 0, offsetY: 12, color: '#3e2723', blur: 8, stroke: true, fill: true },
  padding: { x: 24, y: 24 },
};

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

/**
 * The start screen: the painted meadow with the four element babies, "Sprout & Spark" in the sky, a face for each saved
 * player (tap one to play as them), a big wooden Play button (continues the current player, or makes the first one), a
 * "+" for a new player, a settings gear, and, only when the game was opened from the Arcade Hub, a way back to it. The
 * small version tag is also the hidden doorway to the grown-up debug menu (five quick taps) and to the grown-up screen
 * with the play log (hold it for 3 seconds).
 */
export class TitleScene extends Phaser.Scene {
  private data_!: GameData;
  private store!: SaveStore;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private layer!: Phaser.GameObjects.Container;
  private locked = false;
  /** 'main' shows Play and the saved faces; 'pick' shows the four faces to choose for a new player. */
  private mode: 'main' | 'pick' = 'main';
  private fromHub = false;
  private taps = emptyRun();
  /** When the press on the version tag began, and the finger doing it. */
  private holdStart: number | null = null;
  private holdPointer: Phaser.Input.Pointer | null = null;

  constructor() {
    super('Title');
  }

  create(): void {
    setSafe(true);
    audioBus.enterScene('Title');
    this.data_ = this.registry.get('data') as GameData;
    this.store = this.registry.get('saveStore') as SaveStore;
    this.locked = false;
    this.mode = 'main';
    this.taps = emptyRun();
    this.holdStart = null;
    this.fromHub = detectHub();
    this.background = this.add.rectangle(0, 0, 10, 10, 0xbfe3f7);
    this.paintedBg = makeBackground(this, 'title', this.scale.width, WORLD_H);
    this.layer = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.render, this));
  }

  private render(): void {
    const w = this.scale.width;
    this.tweens.killAll();
    this.layer.removeAll(true);
    this.holdStart = null;
    this.background.setPosition(w / 2, WORLD_H / 2).setSize(w, WORLD_H);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_H);
    const players = this.store.profiles().players;
    const plus = canAddPlayer(this.store.profiles());
    const l = titleLayout(w, players.length + (plus ? 1 : 0));
    this.drawTitle(l.titleX, l.titleY, l.titleMaxW);
    if (this.fromHub) this.layer.add(makeIconButton(this, l.back, drawHouse, () => goToHub()));
    this.layer.add(makeIconButton(this, l.gear, drawGear, () => this.openSettings()));
    this.drawVersion(l.versionX, l.versionY, l.versionHit);
    if (this.mode === 'pick') this.drawPick(w);
    else this.drawMain(l, players, plus);
  }

  private drawTitle(x: number, y: number, maxW: number): void {
    const t = this.add.text(x, y, 'Sprout & Spark', TITLE_STYLE).setOrigin(0.5);
    if (t.width > maxW) t.setScale(maxW / t.width);
    this.layer.add(t);
    this.tweens.add({ targets: t, y: y - 10, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private drawVersion(x: number, y: number, hit: { x: number; y: number; w: number; h: number }): void {
    const text = this.add
      .text(x, y, `v${__APP_VERSION__}`, { fontFamily: 'Arial, sans-serif', fontSize: '24px', color: '#ffffff', stroke: '#3e2723', strokeThickness: 5 })
      .setOrigin(1, 1);
    const zone = this.add.zone(hit.x, hit.y, hit.w, hit.h).setInteractive();
    zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.holdStart = this.time.now;
      this.holdPointer = pointer;
    });
    zone.on('pointerup', () => {
      if (releaseIsTap(this.holdStart, this.time.now)) this.onVersionTap();
      this.holdStart = null;
    });
    zone.on('pointerout', () => (this.holdStart = null));
    this.layer.add([text, zone]);
  }

  /** Holding the version tag opens the grown-up screen. */
  update(): void {
    if (this.holdStart === null) return;
    if (!this.holdPointer?.isDown) {
      this.holdStart = null;
    } else if (!this.locked && holdProgress(this.holdStart, this.time.now, PARENT_HOLD_MS) >= 1) {
      this.holdStart = null;
      this.locked = true;
      this.scene.start('GrownUp');
    }
  }

  /** Five quick taps on the version tag open the debug menu. Nothing on screen says so. */
  private onVersionTap(): void {
    if (this.locked) return;
    const r = nextTap(this.taps, this.time.now);
    this.taps = r.run;
    if (r.open) {
      this.locked = true;
      this.scene.start('Debug');
    }
  }

  private drawMain(l: ReturnType<typeof titleLayout>, players: Player[], plus: boolean): void {
    const current = this.store.profiles().current;
    players.forEach((p, i) => this.layer.add(this.faceButton(l.faces[i]!, p.face, hex(p.color), FACE_BTN, p.id === current, () => void this.play(p))));
    if (plus) this.layer.add(this.plusButton(l.faces[players.length]!, () => this.setMode('pick')));
    const play = makeIconButton(this, l.play, drawPlay, () => void this.playCurrent(), 0.3);
    this.layer.add(play);
    this.tweens.add({ targets: play, scale: 1.06, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private drawPick(w: number): void {
    const p = pickLayout(w, PLAYER_FACES.length);
    PLAYER_FACES.forEach((face, i) => this.layer.add(this.faceButton(p.faces[i]!, face, 0xbcaaa4, PICK_BTN, false, () => void this.create_(face))));
    this.layer.add(makeIconButton(this, p.cancel, drawCross, () => this.setMode('main')));
  }

  private setMode(mode: 'main' | 'pick'): void {
    if (this.locked) return;
    this.mode = mode;
    this.render();
  }

  /** A round face button: the painted gold ring around the player's face (a soft glow behind the current player). */
  private faceButton(r: { x: number; y: number }, face: PlayerFace, color: number, size: number, current: boolean, onTap: () => void): Phaser.GameObjects.Container {
    const art = makeFaceArt(this, this.data_, face, color);
    const ringD = size * RING_PER_FACE;
    const ring = makeUiImage(this, 'ring', ringD, ringD * (383 / 384));
    art.setScale((ringD * RING_HOLLOW) / FACE_ART);
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (current) parts.push(this.add.circle(0, 0, ringD * 0.6, 0xfff176, 0.7));
    if (ring) parts.push(ring);
    parts.push(art);
    const box = this.add.container(r.x, r.y, parts);
    box.setSize(size, size);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => {
      if (this.locked) return;
      audioBus.play('button');
      this.tweens.add({ targets: box, scale: 1.12, duration: 80, yoyo: true });
      this.time.delayedCall(90, onTap);
    });
    return box;
  }

  private plusButton(r: { x: number; y: number; w: number; h: number }, onTap: () => void): Phaser.GameObjects.Container {
    const ring = this.add.circle(0, 0, r.w * 0.5, 0xffffff).setStrokeStyle(12, 0xbcaaa4);
    const g = this.add.graphics();
    g.fillStyle(0x8d6e63, 1);
    g.fillRoundedRect(-r.w * 0.26, -r.w * 0.06, r.w * 0.52, r.w * 0.12, 6);
    g.fillRoundedRect(-r.w * 0.06, -r.w * 0.26, r.w * 0.12, r.w * 0.52, 6);
    const box = this.add.container(r.x, r.y, [ring, g]);
    box.setSize(r.w, r.h);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => {
      if (this.locked) return;
      audioBus.play('button');
      this.time.delayedCall(0, onTap);
    });
    return box;
  }

  private openSettings(): void {
    if (this.locked) return;
    this.locked = true;
    this.scene.start('Settings', { from: 'Title' });
  }

  /** Play: continue the current (or last) player. With nobody saved yet, make the first player with the first face. */
  private async playCurrent(): Promise<void> {
    if (this.locked) return;
    this.locked = true;
    const profiles = this.store.profiles();
    let player: Player | null = profiles.players.find((p) => p.id === profiles.current) ?? profiles.players[0] ?? null;
    player ??= await this.store.addPlayer(PLAYER_FACES[0]);
    if (!player || !(await startPlayer(this, this.store, player))) this.locked = false;
  }

  private async play(player: Player): Promise<void> {
    if (this.locked) return;
    this.locked = true;
    if (!(await startPlayer(this, this.store, player))) this.locked = false;
  }

  /** A face was chosen for a new player: make them and start. */
  private async create_(face: PlayerFace): Promise<void> {
    if (this.locked) return;
    this.locked = true;
    const player = await this.store.addPlayer(face);
    if (!player || !(await startPlayer(this, this.store, player))) {
      this.locked = false;
      this.mode = 'main';
      this.render();
    }
  }
}
