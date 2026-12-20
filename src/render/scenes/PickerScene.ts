import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import type { Player, PlayerFace } from '../../save/profiles';
import { MAX_PLAYERS, PLAYER_FACES, canAddPlayer } from '../../save/profiles';
import type { SaveStore } from '../../save/saveStore';
import { WORLD_HEIGHT } from '../scale';
import { rowCenterX } from '../feel';
import { makeFaceArt } from '../draw';
import { makeBackground, fitBackground } from '../art';
import { startPlayer } from '../play';

const RING = 270;
const SPACING = 300;
const ROW_Y = 600;

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

/**
 * Who is playing? Big faces (an element shape in a colored ring), one per player, and a big "+" to add one.
 * No reading needed. Tapping a face loads that player's save and starts the board.
 */
export class PickerScene extends Phaser.Scene {
  private data_!: GameData;
  private store!: SaveStore;
  private layer!: Phaser.GameObjects.Container;
  private locked = false;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  /** What the row is showing, so a resize can draw the same thing again centered. */
  private mode: 'players' | 'faces' = 'players';

  private placeBackground(): void {
    const w = this.scale.width;
    this.background.setPosition(w / 2, WORLD_HEIGHT / 2).setSize(w, WORLD_HEIGHT);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_HEIGHT);
  }

  private onResize(): void {
    this.placeBackground();
    if (this.mode === 'faces') this.showNewFaces();
    else this.showPlayers();
  }

  constructor() {
    super('Picker');
  }

  create(): void {
    setSafe(true);
    this.data_ = this.registry.get('data') as GameData;
    this.store = this.registry.get('saveStore') as SaveStore;
    this.locked = false;
    this.background = this.add.rectangle(0, 0, 10, 10, 0xfff3d6);
    this.paintedBg = makeBackground(this, 'board', this.scale.width, WORLD_HEIGHT);
    this.layer = this.add.container(0, 0);
    this.placeBackground();
    this.showPlayers();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private makeFace(x: number, y: number, face: PlayerFace, ringColor: number, onTap: () => void): void {
    const box = this.add.container(x, y, [makeFaceArt(this, this.data_, face, ringColor)]);
    box.setSize(RING, RING);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => {
      if (this.locked) return;
      this.tweens.add({ targets: box, scale: 1.1, duration: 80, yoyo: true });
      onTap();
    });
    this.layer.add(box);
  }

  private rowX(count: number, n: number): number {
    return rowCenterX(this.scale.width, count, n, SPACING);
  }

  /** One face per player, then a big "+" while there is room. With nobody yet, go straight to choosing a face. */
  private showPlayers(): void {
    this.layer.removeAll(true);
    this.mode = 'players';
    const players = this.store.profiles().players;
    if (players.length === 0) {
      this.showNewFaces();
      return;
    }
    const plus = canAddPlayer(this.store.profiles());
    const count = players.length + (plus ? 1 : 0);
    players.forEach((p, n) => this.makeFace(this.rowX(count, n), ROW_Y, p.face, hex(p.color), () => void this.play(p)));
    if (plus) this.makePlus(this.rowX(count, players.length), ROW_Y);
  }

  private makePlus(x: number, y: number): void {
    const ring = this.add.circle(0, 0, RING / 2, 0xffffff).setStrokeStyle(22, 0xbcaaa4);
    const g = this.add.graphics();
    g.fillStyle(0x8d6e63, 1);
    g.fillRoundedRect(-70, -16, 140, 32, 12);
    g.fillRoundedRect(-16, -70, 32, 140, 12);
    const box = this.add.container(x, y, [ring, g]);
    box.setSize(RING, RING);
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => {
      if (!this.locked) this.showNewFaces();
    });
    this.layer.add(box);
  }

  /** The four element shapes: tap one to make a new player with that face. */
  private showNewFaces(): void {
    this.layer.removeAll(true);
    this.mode = 'faces';
    PLAYER_FACES.forEach((face, n) => {
      this.makeFace(this.rowX(MAX_PLAYERS, n), ROW_Y, face, 0xbcaaa4, () => void this.create_(face));
    });
  }

  private async create_(face: PlayerFace): Promise<void> {
    this.locked = true;
    const player = await this.store.addPlayer(face);
    if (!player) {
      this.locked = false;
      this.showPlayers();
      return;
    }
    await this.play(player);
  }

  private async play(player: Player): Promise<void> {
    this.locked = true;
    if (!(await startPlayer(this, this.store, player))) this.locked = false;
  }
}
