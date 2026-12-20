import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import type { Piece } from '../../sim/board';
import { creaturePower, type EnemyTeam, type FightEvent, type FightResult, type FightSide } from '../../sim/fight';
import type { FightRules } from '../../sim/rules';
import { colorForKind, isElement, makeCreatureArt, makePropImage, makeSkipArt, makeStar, GOLD, GOLD_EDGE } from '../draw';
import { STAR_TEXT_DX, STAR_TOTAL_X, STAR_TOTAL_Y, cellCenter, fightBoardLayout, fightTimeline, fighterRadius, type GridLayout } from '../feel';
import { WORLD_HEIGHT } from '../scale';

export interface FightSceneData {
  /** The player's creatures in board cell order (this is the sim's team order). */
  team: Piece[];
  /** The board cell each team creature sits in (same length as `team`). */
  cells: number[];
  /** The shape of the player's board; the enemy board has the same shape. */
  cols: number;
  rows: number;
  enemy: EnemyTeam;
  fight: FightResult;
  rules: FightRules;
  /** Star total before this fight (shown top-left; a win flies one more star to it). */
  stars: number;
}

const SKIP_SIZE = 130;
const BAR_H = 14;

interface Fighter {
  side: FightSide;
  kind: string;
  container: Phaser.GameObjects.Container;
  bar: Phaser.GameObjects.Rectangle;
  barBack: Phaser.GameObjects.Rectangle;
  radius: number;
  boss: boolean;
  maxHp: number;
  hp: number;
  homeX: number;
  homeY: number;
  down: boolean;
}

/**
 * The fight, shown on top of the board. It only plays back the events the sim already made; it changes nothing.
 * The player's board on the left and the enemy board (same shape) on the right, facing each other, every creature in
 * its own cell, an hp bar under each (no numbers). The skip button is always there.
 * When it ends it stops itself, resumes the board and tells it the result ('fight-done').
 */
export class FightScene extends Phaser.Scene {
  private fightData!: FightSceneData;
  private data_!: GameData;
  private background!: Phaser.GameObjects.Rectangle;
  private slotLayer!: Phaser.GameObjects.Graphics;
  private fighterLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private resultLayer!: Phaser.GameObjects.Container;
  private starIcon!: Phaser.GameObjects.Container;
  private starText!: Phaser.GameObjects.Text;
  private skip!: Phaser.GameObjects.Container;
  private players: Fighter[] = [];
  private enemies: Fighter[] = [];
  /** False while the teams slide in; layout leaves fighters alone until then. */
  private introDone = false;
  private mode: 'fight' | 'result' | 'done' = 'fight';
  private stars = 0;
  /** Bumped when the fight is skipped, so late callbacks do nothing. */
  private generation = 0;

  constructor() {
    super('Fight');
  }

  init(data: FightSceneData): void {
    this.fightData = data;
  }

  create(): void {
    setSafe(false);
    this.data_ = this.registry.get('data') as GameData;
    this.mode = 'fight';
    this.introDone = false;
    this.stars = this.fightData.stars;
    this.players = [];
    this.enemies = [];
    this.generation++;
    this.background = this.add.rectangle(0, 0, 10, 10, 0xe3f2fd).setInteractive(); // also swallows taps meant for the board
    this.slotLayer = this.add.graphics();
    this.fighterLayer = this.add.container(0, 0);
    this.fxLayer = this.add.container(0, 0);
    this.resultLayer = this.add.container(0, 0);
    this.starIcon = this.add.container(0, 0, [makeStar(this, 34)]);
    this.starText = this.add.text(0, 0, String(this.stars), { fontFamily: 'Arial, sans-serif', fontSize: '52px', color: '#5d4037' }).setOrigin(0, 0.5);
    this.skip = makeSkipArt(this).setSize(SKIP_SIZE, SKIP_SIZE);
    this.skip.setInteractive({ useHandCursor: true });
    this.skip.on('pointerdown', () => this.onSkip());
    this.buildFighters();
    this.layout();
    this.schedule();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));
  }

  // ---------------------------------------------------------------- build and layout

  private buildFighters(): void {
    const { team, enemy, rules } = this.fightData;
    const seconds = rules.fight.fightSeconds;
    team.forEach((p) => this.players.push(this.makeFighter('player', p.kind, p.level, creaturePower(p.kind, p.level, rules) * (p.champion ? rules.champion.powerMultiplier : 1) * seconds, false, p.champion === true)));
    enemy.enemies.forEach((e) => this.enemies.push(this.makeFighter('enemy', e.kind, e.level, e.power * seconds, e.boss)));
  }

  private makeFighter(side: FightSide, kind: string, level: number, maxHp: number, boss: boolean, champion = false): Fighter {
    const dot = makeCreatureArt(this, this.data_, kind, level, 50, { boss, champion });
    const barBack = this.add.rectangle(0, 0, 100, BAR_H, 0xffffff).setStrokeStyle(3, 0x5d4037);
    const bar = this.add.rectangle(0, 0, 100, BAR_H, 0x66bb6a).setOrigin(0, 0.5);
    const container = this.add.container(0, 0, [dot, barBack, bar]);
    this.fighterLayer.add(container);
    return { side, kind, container, bar, barBack, radius: 50, boss, maxHp, hp: maxHp, homeX: 0, homeY: 0, down: false };
  }

  /** Put everything where it belongs for the current world width. Safe to call at any time (resize). */
  private layout(): void {
    const w = this.scale.width;
    this.background.setPosition(w / 2, WORLD_HEIGHT / 2).setSize(w, WORLD_HEIGHT);
    if (this.background.input) (this.background.input.hitArea as Phaser.Geom.Rectangle).setSize(w, WORLD_HEIGHT);
    const boards = fightBoardLayout(w, this.fightData.cols, this.fightData.rows);
    this.drawSlots(boards);
    this.place(this.players, boards.player, this.fightData.cells);
    this.place(this.enemies, boards.enemy, this.enemies.map((_, i) => i));
    this.starIcon.setPosition(STAR_TOTAL_X, STAR_TOTAL_Y);
    this.starText.setPosition(STAR_TOTAL_X + STAR_TEXT_DX, STAR_TOTAL_Y);
    this.skip.setPosition(w - 20 - SKIP_SIZE / 2, 20 + SKIP_SIZE / 2);
    this.resultLayer.setPosition(w / 2, WORLD_HEIGHT / 2);
  }

  /** Faint slots for every cell of both boards, so empty cells still show the board's shape. */
  private drawSlots(boards: { player: GridLayout; enemy: GridLayout }): void {
    const g = this.slotLayer;
    g.clear();
    for (const grid of [boards.player, boards.enemy]) {
      const color = grid === boards.player ? 0x90caf9 : 0xef9a9a;
      for (let i = 0; i < grid.cols * grid.rows; i++) {
        const c = cellCenter(grid, i);
        const inset = grid.cell * 0.06;
        g.fillStyle(color, 0.22).fillRoundedRect(c.x - grid.cell / 2 + inset, c.y - grid.cell / 2 + inset, grid.cell - inset * 2, grid.cell - inset * 2, grid.cell * 0.12);
      }
    }
  }

  /** Fighter i stands in board cell `cellOf[i]` of `grid`. */
  private place(team: Fighter[], grid: GridLayout, cellOf: number[]): void {
    team.forEach((f, i) => {
      const p = cellCenter(grid, cellOf[i] ?? i);
      const radius = fighterRadius(grid.cell, f.boss ? 1.3 : 1);
      f.homeX = p.x;
      f.homeY = p.y;
      f.radius = radius;
      // The dot is drawn at radius 50; scale it. The bar sits under it.
      const dot = f.container.list[0] as Phaser.GameObjects.Container;
      dot.setScale(radius / 50);
      f.barBack.setPosition(0, radius + 16).setSize(radius * 2, BAR_H);
      f.bar.setPosition(-radius, radius + 16);
      this.updateBar(f);
      if (!f.down && this.introDone) f.container.setPosition(p.x, p.y);
    });
  }

  private updateBar(f: Fighter): void {
    const ratio = Math.max(0, Math.min(1, f.hp / f.maxHp));
    f.bar.setSize(f.radius * 2 * ratio, BAR_H);
    f.bar.setFillStyle(ratio > 0.5 ? 0x66bb6a : ratio > 0.25 ? 0xffca28 : 0xffa726);
    f.bar.setVisible(ratio > 0);
  }

  // ---------------------------------------------------------------- the fight

  /** Intro, then every hit one at a time, then the result, all on the timeline from fightTimeline. */
  private schedule(): void {
    const { fight } = this.fightData;
    const timeline = fightTimeline(fight.events, fight.ticks, { player: this.players.map((f) => f.maxHp), enemy: this.enemies.map((f) => f.maxHp) });
    const gen = this.generation;
    this.playIntro();
    for (const step of timeline.steps) {
      this.time.delayedCall(step.atMs, () => {
        if (gen !== this.generation || this.mode !== 'fight') return;
        if (step.event.type === 'hit') this.playHit(step.event, timeline.attackMs);
        else this.playDown(step.event);
      });
    }
    this.time.delayedCall(timeline.totalMs, () => {
      if (gen === this.generation && this.mode === 'fight') this.showResult();
    });
  }

  private team(side: FightSide): Fighter[] {
    return side === 'player' ? this.players : this.enemies;
  }

  /** Both teams slide in from their screen edges, then do a little bounce facing each other. */
  private playIntro(): void {
    const w = this.scale.width;
    const gen = this.generation;
    const all = [...this.players, ...this.enemies];
    all.forEach((f, i) => {
      const fromX = f.side === 'player' ? -f.radius * 3 : w + f.radius * 3;
      f.container.setPosition(fromX, f.homeY);
      this.tweens.add({
        targets: f.container,
        x: f.homeX,
        duration: 650,
        delay: (i % 5) * 30,
        ease: 'Cubic.Out',
        onComplete: () => {
          if (gen !== this.generation) return;
          f.container.setPosition(f.homeX, f.homeY);
          const toward = f.side === 'player' ? 1 : -1;
          this.tweens.add({ targets: f.container, x: f.homeX + toward * 36, y: f.homeY - 30, duration: 170, yoyo: true, repeat: 1, ease: 'Sine.Out', onComplete: () => f.container.setPosition(f.homeX, f.homeY) });
        },
      });
    });
    this.time.delayedCall(1100, () => {
      if (gen !== this.generation) return;
      this.introDone = true;
      this.layout();
    });
  }

  /** The attacker dashes most of the way to its target and back; the target shakes, flashes and loses health. */
  private playHit(ev: Extract<FightEvent, { type: 'hit' }>, attackMs: number): void {
    const attacker = this.team(ev.side)[ev.from];
    const target = this.team(ev.side === 'player' ? 'enemy' : 'player')[ev.to];
    if (!attacker || !target) return;
    const dx = target.homeX - attacker.homeX;
    const dy = target.homeY - attacker.homeY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const frac = Math.max(0, 1 - ((attacker.radius + target.radius) * 0.8) / dist);
    const leg = attackMs * 0.35;
    const gen = this.generation;
    if (!attacker.down) {
      this.tweens.killTweensOf(attacker.container);
      attacker.container.setPosition(attacker.homeX, attacker.homeY);
      this.fighterLayer.bringToTop(attacker.container);
      this.tweens.add({ targets: attacker.container, x: attacker.homeX + dx * frac, y: attacker.homeY + dy * frac, duration: leg, yoyo: true, ease: 'Sine.InOut', onComplete: () => attacker.container.setPosition(attacker.homeX, attacker.homeY) });
    }
    this.time.delayedCall(leg, () => {
      if (gen !== this.generation) return;
      target.hp -= ev.damage;
      this.updateBar(target);
      const dot = target.container.list[0] as Phaser.GameObjects.Container;
      this.tweens.killTweensOf(dot);
      dot.setX(0);
      this.tweens.add({ targets: dot, x: 14, duration: Math.max(30, attackMs * 0.08), yoyo: true, repeat: 2, onComplete: () => dot.setX(0) });
      this.flashPicture(dot);
      if (ev.strong) this.strongEffect(attacker.kind, target.container.x, target.container.y, target.radius);
      else this.puff(target.container.x, target.container.y, target.radius);
    });
  }

  private playDown(ev: Extract<FightEvent, { type: 'down' }>): void {
    const f = this.team(ev.side)[ev.index];
    if (!f) return;
    f.down = true;
    f.hp = 0;
    this.updateBar(f);
    this.tweens.add({ targets: f.container, scale: 0.2, alpha: 0, duration: 350, ease: 'Quad.In' });
  }

  /** A quick white flash of the target's picture (tint, cleared after 120 ms). */
  private flashPicture(dot: Phaser.GameObjects.Container): void {
    const pics = dot.list.filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image);
    for (const pic of pics) pic.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(120, () => {
      for (const pic of pics) if (pic.scene) pic.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
  }

  /** Destroy an effect object no later than `ms` from now, whatever its tween does. */
  private expire(obj: Phaser.GameObjects.GameObject, ms: number): void {
    this.time.delayedCall(ms, () => {
      if (obj.scene) obj.destroy();
    });
  }

  private fly(obj: Phaser.GameObjects.GameObject & { x: number; y: number }, dx: number, dy: number, ms: number, extra: Record<string, unknown> = {}): void {
    this.fxLayer.add(obj);
    this.expire(obj, ms + 80);
    this.tweens.add({ targets: obj, x: obj.x + dx, y: obj.y + dy, alpha: 0, duration: ms, ease: 'Quad.Out', onComplete: () => obj.destroy(), ...extra });
  }

  /** Quick white ring for a normal hit (no filled disc over the face); gone in 220 ms. */
  private puff(x: number, y: number, r: number): void {
    const c = this.add.circle(x, y, r * 0.6, 0xffffff, 0).setStrokeStyle(Math.max(4, r * 0.1), 0xffffff);
    this.fxLayer.add(c);
    this.expire(c, 300);
    this.tweens.add({ targets: c, scale: 1.5, alpha: 0, duration: 220, ease: 'Quad.Out', onComplete: () => c.destroy() });
  }

  /** Big picture for a strong hit, chosen by the attacker's element. Hybrids use their own color and a star burst. */
  private strongEffect(kind: string, x: number, y: number, r: number): void {
    const color = colorForKind(this.data_, kind);
    const reach = r * 1.6;
    const ring = (n: number, make: (a: number, i: number) => (Phaser.GameObjects.GameObject & { x: number; y: number }) | null, dist: number, drop: number, ms: number): void => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3;
        const o = make(a, i);
        if (o) this.fly(o, Math.cos(a) * dist, Math.sin(a) * dist + drop, ms);
      }
    };
    if (!isElement(this.data_, kind)) {
      this.puff(x, y, r);
      ring(8, (a, i) => this.add.star(x, y, 5, r * 0.12, r * (i % 2 ? 0.28 : 0.38), color).setStrokeStyle(3, 0xffffff), reach, 0, 480);
      return;
    }
    switch (kind) {
      case 'water':
        ring(8, (a, i) => this.add.circle(x, y, r * (i % 2 ? 0.14 : 0.2), 0x4fc3f7).setStrokeStyle(3, 0x0277bd), reach, r * 0.6, 520);
        break;
      case 'fire': {
        const core = this.add.circle(x, y, r * 0.6, 0xffeb3b, 0).setStrokeStyle(Math.max(6, r * 0.14), 0xffeb3b);
        this.fxLayer.add(core);
        this.expire(core, 450);
        this.tweens.add({ targets: core, scale: 1.7, alpha: 0, duration: 380, onComplete: () => core.destroy() });
        ring(7, (a, i) => this.add.triangle(x, y, -r * 0.14, r * 0.2, r * 0.14, r * 0.2, 0, -r * 0.3, i % 2 ? 0xff7043 : 0xffa726).setRotation(a + Math.PI / 2), reach, -r * 0.3, 480);
        break;
      }
      case 'earth':
        ring(7, (a, i) => this.add.rectangle(x, y, r * 0.3, r * 0.24, i % 2 ? 0x8d6e63 : 0x66bb6a).setStrokeStyle(3, 0x4e342e).setAngle(a * 57), reach * 0.8, r * 0.8, 560);
        break;
      default: {
        // air: soft lavender puffs swirl outward (an arc outline is not used: Phaser closes it with a chord, which read as a "no" sign)
        ring(8, (_a, i) => this.add.circle(x, y, r * (i % 2 ? 0.14 : 0.2), i % 2 ? 0xffffff : color, 0.9).setStrokeStyle(3, 0x9575cd), reach * 0.85, r * 0.7, 560);
      }
    }
  }

  // ---------------------------------------------------------------- result

  private onSkip(): void {
    if (this.mode === 'fight') {
      this.generation++; // late fight callbacks do nothing
      this.time.removeAllEvents();
      this.tweens.killAll();
      this.fxLayer.removeAll(true);
      this.jumpToEnd();
      this.showResult();
    } else if (this.mode === 'result') {
      this.finish();
    }
  }

  /** Show every fighter as it stands at the end of the fight (used by skip). */
  private jumpToEnd(): void {
    this.introDone = true;
    for (const f of [...this.players, ...this.enemies]) {
      f.hp = f.maxHp;
      f.down = false;
    }
    for (const ev of this.fightData.fight.events) {
      if (ev.type === 'hit') {
        const target = this.team(ev.side === 'player' ? 'enemy' : 'player')[ev.to];
        if (target) target.hp -= ev.damage;
      } else {
        const f = this.team(ev.side)[ev.index];
        if (f) f.down = true;
      }
    }
    for (const f of [...this.players, ...this.enemies]) {
      this.updateBar(f);
      (f.container.list[0] as Phaser.GameObjects.Container).setX(0);
      f.container.setPosition(f.homeX, f.homeY).setScale(f.down ? 0.2 : 1).setAlpha(f.down ? 0 : 1);
    }
  }

  private showResult(): void {
    this.mode = 'result';
    const gen = this.generation;
    const win = this.fightData.fight.result === 'win';
    if (win) {
      // Fighters take a step back so the stars are the main thing on screen.
      this.tweens.add({ targets: this.fighterLayer, alpha: 0.35, duration: 250 });
      this.winAnimation(gen);
    } else {
      // Nobody is "beaten": the whole team is back on its feet, full of health, for a happy hop.
      for (const f of this.players) {
        this.tweens.killTweensOf(f.container);
        f.down = false;
        f.hp = f.maxHp;
        this.updateBar(f);
        f.container.setPosition(f.homeX, f.homeY).setScale(1).setAlpha(1);
      }
      this.tooWeakAnimation(gen);
    }
  }

  private winAnimation(gen: number): void {
    const burst: Phaser.GameObjects.Star[] = [];
    for (let i = 0; i < 12; i++) {
      const s = makeStar(this, i % 3 === 0 ? 70 : 42).setPosition(0, 0).setScale(0.2);
      this.resultLayer.add(s);
      burst.push(s);
      const a = (i / 12) * Math.PI * 2;
      const d = 200 + (i % 3) * 90;
      this.tweens.add({ targets: s, x: Math.cos(a) * d, y: Math.sin(a) * d, scale: 1, angle: 90, duration: 600, ease: 'Back.Out', delay: i * 20 });
    }
    const big = makeStar(this, 130).setScale(0.1);
    this.resultLayer.add(big);
    this.tweens.add({ targets: big, scale: 1, angle: 360, duration: 650, ease: 'Back.Out' });
    // After a moment the big star flies to the star total.
    this.time.delayedCall(1100, () => {
      if (gen !== this.generation) return;
      burst.forEach((s) => this.tweens.add({ targets: s, alpha: 0, scale: 0.2, duration: 250 }));
      const w = this.scale.width;
      this.tweens.add({
        targets: big,
        x: STAR_TOTAL_X - w / 2,
        y: STAR_TOTAL_Y - WORLD_HEIGHT / 2,
        scale: 0.26,
        angle: 720,
        duration: 650,
        ease: 'Quad.InOut',
        onComplete: () => {
          if (gen !== this.generation) return;
          big.destroy();
          this.stars += 1;
          this.starText.setText(String(this.stars));
          this.tweens.add({ targets: this.starIcon, scale: 1.5, duration: 140, yoyo: true });
          this.time.delayedCall(550, () => this.finish());
        },
      });
    });
  }

  private tooWeakAnimation(gen: number): void {
    // A gold lucky egg bounces in, and the team does a friendly little hop.
    const eggPic = makePropImage(this, 'egg_lucky', 300);
    const egg = this.add.container(0, -500, [
      this.add.circle(0, 0, 150, 0xfff176, 0.5),
      ...(eggPic
        ? [eggPic]
        : [
            this.add.ellipse(0, 0, 200, 260, GOLD).setStrokeStyle(10, GOLD_EDGE),
            this.add.circle(-30, -40, 22, 0xffffff),
            this.add.circle(36, 20, 26, 0xfff59d),
            this.add.circle(-20, 70, 18, 0xffffff),
          ]),
    ]);
    this.resultLayer.add(egg);
    this.tweens.add({ targets: egg, y: 0, duration: 900, ease: 'Bounce.Out' });
    this.tweens.add({ targets: egg, angle: { from: -6, to: 6 }, duration: 200, yoyo: true, repeat: 4, delay: 900, onComplete: () => egg.setAngle(0) });
    this.players.forEach((f, i) => {
      if (f.down) return;
      this.tweens.add({ targets: f.container, y: f.homeY - 40, duration: 220, yoyo: true, repeat: 1, delay: 400 + (i % 6) * 70, ease: 'Sine.Out' });
    });
    this.time.delayedCall(2400, () => {
      if (gen === this.generation) this.finish();
    });
  }

  private finish(): void {
    if (this.mode === 'done') return;
    this.mode = 'done';
    this.generation++;
    const result = this.fightData.fight.result;
    const board = this.scene.get('Board');
    this.scene.stop();
    this.scene.resume('Board');
    board.events.emit('fight-done', result);
  }
}
