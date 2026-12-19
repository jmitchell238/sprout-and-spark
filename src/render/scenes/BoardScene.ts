import Phaser from 'phaser';
import type { Creature, GameData } from '../../data/schema';
import {
  canTap,
  createBoard,
  creaturesMade,
  dragMerge,
  emptyCount,
  gridForFightLevel,
  resizeBoard,
  spawnEggs,
  tapMerge,
  updateBest,
  type BestLevels,
  type Board,
  type BoardEvent,
  type Piece,
  type Rules,
} from '../../sim/board';
import { mulberry32 } from '../../sim/rng';
import { rulesFromData } from '../../sim/rules';
import { cellAtPoint, cellCenter, exceedsDragThreshold, gridLayout, planAnimation, type AnimStep, type GridLayout } from '../feel';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scale';

const GRID_LEFT = 80;
const GRID_TOP = 300;
const GRID_MAX_W = 1000;
const GRID_MAX_H = 800;
const CELL_MAX = 200;
const EGG_X = 1340;
const EGG_Y = 760;
const EGG_R = 150;

// Feel: timings (milliseconds) and sizes (world units). These are not balance numbers.
const HOP_MS = 200; // the matching creature hops to the tapped one
const HOP_CHAIN_MS = 150; // a hop in a chain
const HOP_ARC = 70; // how high the hop rises above the straight line
const CHAIN_GAP_MS = 40; // pause before the next hop of a chain
const LAND_SQUASH_X = 1.25; // squash on landing
const LAND_SQUASH_Y = 0.8;
const LAND_POP_MS = 150;
const HATCH_START_SCALE = 0.4;
const HATCH_POP_MS = 220;
const HATCH_STAGGER_MS = 25;
const HATCH_STAGGER_MAX_MS = 300;
const GLOW_PULSE_MS = 900; // one half of the soft glow pulse
const GLOW_ALPHA_LOW = 0.35;
const GLOW_ALPHA_HIGH = 0.7;
const GLOW_SCALE_LOW = 0.94;
const GLOW_SCALE_HIGH = 1.08;
const SHAKE_MS = 250;
const SHAKE_DISTANCE = 10;
const DRAG_THRESHOLD = 20; // finger must move this far to count as a drag
const DRAG_SCALE = 1.12;
const SNAP_BACK_MS = 180;

interface PieceView {
  container: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Arc | null;
  key: string;
}

interface DragState {
  pointerId: number;
  from: number;
  startX: number;
  startY: number;
  offX: number;
  offY: number;
  dragging: boolean;
}

function hex(color: string): number {
  return parseInt(color.slice(1), 16);
}

function pieceKey(p: Piece): string {
  return `${p.kind}:${p.level}:${p.lucky ? 1 : 0}`;
}

/**
 * The merge board with placeholder art: colored circles with the level written inside.
 * Tap a creature (or drag it onto another) to merge. The big egg fills every empty cell. Painted art comes later.
 *
 * The sim state (`this.board`) changes the instant the player acts. Animations only catch up: input is never blocked,
 * and a new action first settles the pictures to the true board, then plays its own animation.
 */
export class BoardScene extends Phaser.Scene {
  private data_!: GameData;
  private rules!: Rules;
  private board!: Board;
  private best: BestLevels = {};
  private found = new Set<string>();
  private rng: () => number = mulberry32(1);
  private slotLayer!: Phaser.GameObjects.Container;
  private pieceLayer!: Phaser.GameObjects.Container;
  private hitLayer!: Phaser.GameObjects.Container;
  private eggButton!: Phaser.GameObjects.Container;
  private layout!: GridLayout;
  private views = new Map<number, PieceView>();
  private drag: DragState | null = null;
  /** True while a merge, hatch or snap-back animation is still running. */
  private busy = false;
  /** Bumped whenever running animations are thrown away, so their late callbacks do nothing. */
  private generation = 0;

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
    this.slotLayer = this.add.container(0, 0);
    this.pieceLayer = this.add.container(0, 0);
    this.hitLayer = this.add.container(0, 0);
    this.makeEggButton();
    this.buildGrid();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onCancel(p));
    this.input.on('gameout', () => this.onCancel(null));
    this.reconcile();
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

  // ---------------------------------------------------------------- grid and pictures

  /** Slots and tap targets for the current board size. One target per cell, always the full cell (at least 110). */
  private buildGrid(): void {
    this.slotLayer.removeAll(true);
    this.hitLayer.removeAll(true);
    const { cols, rows, cells } = this.board;
    this.layout = gridLayout(cols, rows, { left: GRID_LEFT, top: GRID_TOP, maxW: GRID_MAX_W, maxH: GRID_MAX_H, cellMax: CELL_MAX });
    const size = this.layout.cell;
    for (let i = 0; i < cells.length; i++) {
      const { x, y } = cellCenter(this.layout, i);
      this.slotLayer.add(this.add.rectangle(x, y, size - 12, size - 12, 0xffe0b2).setStrokeStyle(4, 0xffcc80));
      const hit = this.add.rectangle(x, y, size, size, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(i, p));
      this.hitLayer.add(hit);
    }
  }

  private makeView(index: number, piece: Piece): PieceView {
    const size = this.layout.cell;
    const { x, y } = cellCenter(this.layout, index);
    const radius = size * (0.26 + 0.022 * piece.level);
    const body = this.add.circle(0, 0, radius, this.colorFor(piece.kind));
    body.setStrokeStyle(piece.lucky ? 8 : 4, piece.lucky ? 0xffd600 : 0x5d4037);
    const label = this.add
      .text(0, 0, String(piece.level), { fontFamily: 'Arial, sans-serif', fontSize: `${Math.round(size * 0.3)}px`, color: '#ffffff', stroke: '#5d4037', strokeThickness: 6 })
      .setOrigin(0.5);
    const container = this.add.container(x, y, [body, label]);
    this.pieceLayer.add(container);
    const view: PieceView = { container, glow: null, key: pieceKey(piece) };
    this.views.set(index, view);
    return view;
  }

  private destroyView(index: number): void {
    const view = this.views.get(index);
    if (!view) return;
    this.tweens.killTweensOf(view.container);
    if (view.glow) this.tweens.killTweensOf(view.glow);
    view.container.destroy();
    this.views.delete(index);
  }

  private setGlow(view: PieceView, on: boolean, radius: number, index: number): void {
    if (on && !view.glow) {
      const glow = this.add.circle(0, 0, radius + 12, 0xffffff, GLOW_ALPHA_HIGH);
      view.container.addAt(glow, 0);
      view.glow = glow;
      glow.setAlpha(GLOW_ALPHA_LOW);
      this.tweens.add({
        targets: glow,
        alpha: GLOW_ALPHA_HIGH,
        scale: { from: GLOW_SCALE_LOW, to: GLOW_SCALE_HIGH },
        duration: GLOW_PULSE_MS,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: (index * 90) % 450,
      });
    } else if (!on && view.glow) {
      this.tweens.killTweensOf(view.glow);
      view.glow.destroy();
      view.glow = null;
    }
  }

  /**
   * Make the pictures match `this.board` exactly: right piece in every cell, resting at its cell center, no
   * leftovers. Pieces that already match are kept (so glows do not restart).
   */
  private reconcile(): void {
    const { cells } = this.board;
    for (const index of [...this.views.keys()]) {
      if (index >= cells.length || !cells[index]) this.destroyView(index);
    }
    for (let i = 0; i < cells.length; i++) {
      const piece = cells[i];
      if (!piece) continue;
      let view = this.views.get(i);
      if (view && view.key !== pieceKey(piece)) {
        this.destroyView(i);
        view = undefined;
      }
      if (!view) view = this.makeView(i, piece);
      const { x, y } = cellCenter(this.layout, i);
      view.container.setPosition(x, y).setScale(1).setAlpha(1);
      this.setGlow(view, canTap(this.board, i, this.rules), this.pieceRadius(piece), i);
    }
  }

  private pieceRadius(piece: Piece): number {
    return this.layout.cell * (0.26 + 0.022 * piece.level);
  }

  /** Throw away any running animation and show the true board. Called before every new action. */
  private settle(): void {
    if (!this.busy && this.drag === null) return;
    this.generation++;
    this.busy = false;
    this.drag = null;
    this.tweens.killAll();
    this.eggButton.setAngle(0);
    for (const index of [...this.views.keys()]) this.destroyView(index);
    this.reconcile();
  }

  // ---------------------------------------------------------------- input

  private onEgg(): void {
    if (this.drag) return;
    this.settle();
    if (emptyCount(this.board) === 0) {
      this.tweens.add({ targets: this.eggButton, angle: { from: -6, to: 6 }, duration: 70, yoyo: true, repeat: 2, onComplete: () => this.eggButton.setAngle(0) });
      return;
    }
    const result = spawnEggs(this.board, this.rng, this.best, this.rules);
    this.apply(result.board, result.events, null);
  }

  private onDown(index: number, pointer: Phaser.Input.Pointer): void {
    if (this.drag) return; // only one finger drags at a time
    this.settle();
    if (!this.board.cells[index]) return; // empty cell: nothing
    const center = cellCenter(this.layout, index);
    this.drag = {
      pointerId: pointer.id,
      from: index,
      startX: pointer.worldX,
      startY: pointer.worldY,
      offX: center.x - pointer.worldX,
      offY: center.y - pointer.worldY,
      dragging: false,
    };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const d = this.drag;
    if (!d || pointer.id !== d.pointerId) return;
    if (!d.dragging) {
      if (!exceedsDragThreshold(pointer.worldX - d.startX, pointer.worldY - d.startY, DRAG_THRESHOLD)) return;
      d.dragging = true;
      const view = this.views.get(d.from);
      if (view) {
        this.pieceLayer.bringToTop(view.container);
        view.container.setScale(DRAG_SCALE);
      }
    }
    const view = this.views.get(d.from);
    if (view) view.container.setPosition(pointer.worldX + d.offX, pointer.worldY + d.offY);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    const d = this.drag;
    if (!d || pointer.id !== d.pointerId) return;
    this.drag = null;
    if (!d.dragging) {
      this.onTap(d.from);
      return;
    }
    const target = cellAtPoint(this.layout, pointer.worldX, pointer.worldY);
    if (target !== null && target !== d.from) {
      const result = dragMerge(this.board, d.from, target, this.rules);
      if (result.events.length > 0) {
        const view = this.views.get(d.from);
        if (view) {
          const c = cellCenter(this.layout, target);
          view.container.setPosition(c.x, c.y);
        }
        this.apply(result.board, result.events, d.from);
        return;
      }
    }
    this.snapBack(d.from);
  }

  private onCancel(pointer: Phaser.Input.Pointer | null): void {
    const d = this.drag;
    if (!d || (pointer && pointer.id !== d.pointerId)) return;
    this.drag = null;
    if (d.dragging) this.snapBack(d.from);
  }

  private snapBack(index: number): void {
    const view = this.views.get(index);
    if (!view) return;
    const { x, y } = cellCenter(this.layout, index);
    this.busy = true;
    const gen = this.generation;
    this.tweens.add({
      targets: view.container,
      x,
      y,
      scale: 1,
      duration: SNAP_BACK_MS,
      ease: 'Sine.Out',
      onComplete: () => {
        if (gen === this.generation) this.finish();
      },
    });
  }

  private onTap(index: number): void {
    this.settle();
    const piece = this.board.cells[index];
    if (!piece) return;
    const result = tapMerge(this.board, index, this.rules);
    if (result.events.length === 0) {
      this.shake(index);
      return;
    }
    this.apply(result.board, result.events, null);
  }

  // ---------------------------------------------------------------- animation

  /** Update the sim right away, then let the pictures catch up. The pictures are settled to the old board first. */
  private apply(board: Board, events: BoardEvent[], draggedFrom: number | null): void {
    // Pictures show the old board here (settled), except a dragged piece that has already been placed.
    this.board = board;
    this.best = updateBest(this.best, events, this.rules);
    for (const made of creaturesMade(events)) this.found.add(`${made.kind}:${made.level}`);
    const steps = planAnimation(events, draggedFrom);
    this.busy = true;
    const gen = ++this.generation;
    if (steps.length > 0 && steps[0]!.type === 'hatch') this.playHatches(steps, gen);
    else this.playHops(steps, 0, gen);
  }

  private playHatches(steps: AnimStep[], gen: number): void {
    const hatches = steps.filter((s) => s.type === 'hatch');
    const last = Math.min((hatches.length - 1) * HATCH_STAGGER_MS, HATCH_STAGGER_MAX_MS);
    for (const step of hatches) {
      this.destroyView(step.index);
      const view = this.makeView(step.index, { kind: step.kind, level: step.level, lucky: step.lucky });
      view.container.setScale(HATCH_START_SCALE);
      const delay = Math.min(step.order * HATCH_STAGGER_MS, HATCH_STAGGER_MAX_MS);
      this.tweens.add({
        targets: view.container,
        scale: 1,
        duration: HATCH_POP_MS,
        delay,
        ease: 'Back.Out',
        onComplete: delay === last ? () => this.gate(gen) : undefined,
      });
    }
  }

  /** Only finish when the animation that just ended still belongs to the current action. */
  private gate(gen: number): void {
    if (gen === this.generation) this.finish();
  }

  private playHops(steps: AnimStep[], i: number, gen: number): void {
    if (gen !== this.generation) return;
    const step = steps[i];
    if (!step || step.type !== 'hop') {
      this.finish();
      return;
    }
    const hopper = this.views.get(step.from);
    const last = i === steps.length - 1;
    const land = (): void => {
      if (gen !== this.generation) return;
      this.destroyView(step.from);
      this.destroyView(step.to);
      const view = this.makeView(step.to, { kind: step.kind, level: step.level });
      view.container.setScale(LAND_SQUASH_X, LAND_SQUASH_Y);
      this.tweens.add({
        targets: view.container,
        scaleX: 1,
        scaleY: 1,
        duration: LAND_POP_MS,
        ease: 'Back.Out',
        onComplete: last ? () => this.gate(gen) : undefined,
      });
      if (!last) this.playHops(steps, i + 1, gen);
    };
    if (!hopper || step.skipTravel) {
      land();
      return;
    }
    this.pieceLayer.bringToTop(hopper.container);
    const from = cellCenter(this.layout, step.from);
    const to = cellCenter(this.layout, step.to);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: step.chain ? HOP_CHAIN_MS : HOP_MS,
      delay: i > 0 ? CHAIN_GAP_MS : 0,
      ease: 'Sine.InOut',
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        if (gen !== this.generation) return;
        const t = tween.getValue() ?? 0;
        hopper.container.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - 4 * HOP_ARC * t * (1 - t));
      },
      onComplete: land,
    });
  }

  private finish(): void {
    this.busy = false;
    this.reconcile();
  }

  /** A gentle sideways shake for a creature that cannot merge. */
  private shake(index: number): void {
    const view = this.views.get(index);
    if (!view) return;
    const baseX = cellCenter(this.layout, index).x;
    const gen = this.generation;
    this.busy = true;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: SHAKE_MS,
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        if (gen !== this.generation) return;
        const t = tween.getValue() ?? 0;
        view.container.x = baseX + Math.sin(t * Math.PI * 4) * SHAKE_DISTANCE * (1 - t * 0.4);
      },
      onComplete: () => {
        if (gen !== this.generation) return;
        view.container.x = baseX;
        this.busy = false;
      },
    });
  }

  /** Called when the player reaches a new fight level (not wired to fights yet). */
  growTo(cols: number, rows: number): void {
    this.settle();
    this.board = resizeBoard(this.board, cols, rows);
    this.buildGrid();
    this.reconcile();
  }
}
