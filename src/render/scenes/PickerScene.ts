import Phaser from 'phaser';
import type { GameData } from '../../data/schema';
import type { Player, PlayerFace } from '../../save/profiles';
import { MAX_PLAYERS, PLAYER_FACES, canAddPlayer } from '../../save/profiles';
import type { SaveStore } from '../../save/saveStore';
import { WORLD_HEIGHT } from '../scale';
import { rowCenterX } from '../feel';

const FACE_SIZE = 220; // the colored shape; the ring and tap target are bigger (all well over 110)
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
  /** What the row is showing, so a resize can draw the same thing again centered. */
  private mode: 'players' | 'faces' = 'players';

  private placeBackground(): void {
    const w = this.scale.width;
    this.background.setPosition(w / 2, WORLD_HEIGHT / 2).setSize(w, WORLD_HEIGHT);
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
    this.data_ = this.registry.get('data') as GameData;
    this.store = this.registry.get('saveStore') as SaveStore;
    this.locked = false;
    this.background = this.add.rectangle(0, 0, 10, 10, 0xfff3d6);
    this.layer = this.add.container(0, 0);
    this.placeBackground();
    this.showPlayers();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private elementOf(face: PlayerFace): { color: number; shape: string } {
    const e = this.data_.elements.elements.find((x) => x.id === face);
    return { color: e ? hex(e.color) : 0x999999, shape: e?.shape ?? 'circle' };
  }

  /** A colored element shape inside a ring. */
  private drawShape(g: Phaser.GameObjects.Graphics, shape: string, size: number): void {
    const h = size / 2;
    switch (shape) {
      case 'triangle':
        g.fillTriangle(0, -h, h, h * 0.8, -h, h * 0.8);
        break;
      case 'square':
        g.fillRoundedRect(-h * 0.85, -h * 0.85, size * 0.85, size * 0.85, 24);
        break;
      case 'diamond':
        g.fillPoints([new Phaser.Math.Vector2(0, -h), new Phaser.Math.Vector2(h * 0.85, 0), new Phaser.Math.Vector2(0, h), new Phaser.Math.Vector2(-h * 0.85, 0)], true);
        break;
      default:
        g.fillCircle(0, 0, h * 0.9);
    }
  }

  private makeFace(x: number, y: number, face: PlayerFace, ringColor: number, onTap: () => void): void {
    const { color, shape } = this.elementOf(face);
    const ring = this.add.circle(0, 0, RING / 2, 0xffffff).setStrokeStyle(22, ringColor);
    const g = this.add.graphics();
    g.fillStyle(color, 1);
    this.drawShape(g, shape, FACE_SIZE * 0.8);
    g.lineStyle(6, 0x5d4037, 1);
    const box = this.add.container(x, y, [ring, g]);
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
    const save = await this.store.select(player.id);
    if (!save) {
      this.locked = false;
      return;
    }
    this.scene.start('Board', { save });
  }
}
