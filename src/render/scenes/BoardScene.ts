import Phaser from 'phaser';
import type { Creature, GameData } from '../../data/schema';
import {
  canTap,
  createBoard,
  creaturesMade,
  emptyCount,
  gridForFightLevel,
  resizeBoard,
  spawnEggs,
  tapMerge,
  updateBest,
  type BestLevels,
  type Board,
  type BoardEvent,
  type Rules,
} from '../../sim/board';
import { mulberry32 } from '../../sim/rng';
import { rulesFromData } from '../../sim/rules';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scale';

const GRID_LEFT = 80;
const GRID_TOP = 300;
const GRID_MAX_W = 1000;
const GRID_MAX_H = 800;
const CELL_MAX = 200;
const EGG_X = 1340;
const EGG_Y = 760;
const EGG_R = 150;

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

/**
 * The merge board with placeholder art: colored circles with the level written inside.
 * Tap a creature to merge it. The big egg fills every empty cell. Painted art comes later.
 */
export class BoardScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: Rules;
  private board!: Board;
  private best: BestLevels = {};
  private found = new Set<string>();
  private rng: () => number = mulberry32(1);
  private layer!: Phaser.GameObjects.Container;
  private eggButton!: Phaser.GameObjects.Container;
  private popCells = new Set<number>();
  private cell = CELL_MAX;

  constructor() {
    super('Board');
  }

  create(): void {
    this.data_ = this.registry.get('data') as GameData;
    this.rules = rulesFromData(this.data_);
    const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, 1);
    this.board = createBoard(grid.cols, grid.rows);
    // The seed is chosen here, in the render layer, so the sim itself never reads the clock.
    this.rng = mulberry32(Date.now() % 2147483647);
    this.add.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 0xfff3d6);
    this.add.text(WORLD_WIDTH / 2, 150, 'Sprout & Spark', { fontFamily: 'Arial, sans-serif', fontSize: '96px', color: '#5d4037' }).setOrigin(0.5);
    this.add
      .text(WORLD_WIDTH - 20, WORLD_HEIGHT - 16, `v${__APP_VERSION__}`, { fontFamily: 'Arial, sans-serif', fontSize: '28px', color: '#8d6e63' })
      .setOrigin(1, 1);
    this.layer = this.add.container(0, 0);
    this.makeEggButton();
    this.draw();
  }

  private creatureFor(kind: string, level: number): Creature | undefined {
    return this.data_.creatures.creatures.find((c) => c.element === kind && c.level === level) ?? this.data_.creatures.hybrids.find((h) => h.id === kind);
  }

  private colorFor(kind: string): number {
    const element = this.data_.elements.elements.find((e) => e.id === kind);
    if (element) return hex(element.color);
    const hybrid = this.data_.creatures.hybrids.find((h) => h.id === kind);
    return hybrid ? hex(hybrid.color) : 0x999999;
  }

  private makeEggButton(): void {
    const body = this.add.ellipse(0, 0, EGG_R * 1.6, EGG_R * 2, 0xfff9c4).setStrokeStyle(10, 0xffb300);
    const spots = [
      this.add.circle(-30, -40, 22, 0xffcc80),
      this.add.circle(34, 10, 28, 0xa5d6a7),
      this.add.circle(-20, 55, 20, 0x90caf9),
    ];
    this.eggButton = this.add.container(EGG_X, EGG_Y, [body, ...spots]);
    this.eggButton.setSize(EGG_R * 1.6, EGG_R * 2);
    this.eggButton.setInteractive({ useHandCursor: true });
    this.eggButton.on('pointerdown', () => this.onEgg());
  }

  private onEgg(): void {
    if (emptyCount(this.board) === 0) {
      this.tweens.add({ targets: this.eggButton, angle: { from: -6, to: 6 }, duration: 70, yoyo: true, repeat: 2, onComplete: () => this.eggButton.setAngle(0) });
      return;
    }
    const result = spawnEggs(this.board, this.rng, this.best, this.rules);
    this.apply(result.board, result.events);
  }

  private onTap(index: number): void {
    const result = tapMerge(this.board, index, this.rules);
    if (result.events.length === 0) return;
    this.apply(result.board, result.events);
  }

  private apply(board: Board, events: BoardEvent[]): void {
    this.board = board;
    this.best = updateBest(this.best, events, this.rules);
    for (const made of creaturesMade(events)) this.found.add(`${made.kind}:${made.level}`);
    this.popCells = new Set(events.map((e) => (e.type === 'hatch' ? e.index : e.to)));
    this.draw();
  }

  private draw(): void {
    this.layer.removeAll(true);
    const { cols, rows, cells } = this.board;
    this.cell = Math.min(CELL_MAX, Math.floor(GRID_MAX_W / cols), Math.floor(GRID_MAX_H / rows));
    const size = this.cell;
    const left = GRID_LEFT + (GRID_MAX_W - size * cols) / 2;
    for (let i = 0; i < cells.length; i++) {
      const cx = left + (i % cols) * size + size / 2;
      const cy = GRID_TOP + Math.floor(i / cols) * size + size / 2;
      const slot = this.add.rectangle(cx, cy, size - 12, size - 12, 0xffe0b2).setStrokeStyle(4, 0xffcc80);
      this.layer.add(slot);
      const piece = cells[i];
      if (!piece) continue;
      const radius = size * (0.26 + 0.022 * piece.level);
      const parts: Phaser.GameObjects.GameObject[] = [];
      if (canTap(this.board, i, this.rules)) parts.push(this.add.circle(0, 0, radius + 12, 0xffffff, 0.55));
      const body = this.add.circle(0, 0, radius, this.colorFor(piece.kind));
      body.setStrokeStyle(piece.lucky ? 8 : 4, piece.lucky ? 0xffd600 : 0x5d4037);
      parts.push(body);
      parts.push(this.add.text(0, 0, String(piece.level), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.round(size * 0.3)}px`, color: '#ffffff', stroke: '#5d4037', strokeThickness: 6 }).setOrigin(0.5));
      const group = this.add.container(cx, cy, parts);
      this.layer.add(group);
      if (this.popCells.has(i)) {
        group.setScale(0.4);
        this.tweens.add({ targets: group, scale: 1, duration: 220, ease: 'Back.Out' });
      }
    }
    this.popCells.clear();
    // One tap target per cell, over everything (the cell is always at least 110 world units).
    for (let i = 0; i < cells.length; i++) {
      const cx = left + (i % cols) * size + size / 2;
      const cy = GRID_TOP + Math.floor(i / cols) * size + size / 2;
      const hit = this.add.rectangle(cx, cy, size, size, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.onTap(i));
      this.layer.add(hit);
    }
  }

  /** Called when the player reaches a new fight level (not wired to fights yet). */
  growTo(cols: number, rows: number): void {
    this.board = resizeBoard(this.board, cols, rows);
    this.draw();
  }
}
