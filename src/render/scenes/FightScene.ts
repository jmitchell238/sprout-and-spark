import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import { isSecret, megaOf, type Piece } from '../../sim/board';
import { pieceFightPower, type EnemyTeam, type FightEvent, type FightResult, type FightSide } from '../../sim/fight';
import type { FightRules } from '../../sim/rules';
import { colorForKind, CROWN_ASPECT, DECO, hasCreatureArt, isElement, makeCreatureArt, makePropImage, makeSkipArt, makeStar, GOLD, GOLD_EDGE, INK } from '../draw';
import { ART_ENABLED, fitBackground, makeBackground, makeUiImage, preloadWorldArt, uiTexture } from '../art';
import { MonsterSprite } from '../anim/MonsterSprite';
import { monsterDef } from '../anim/monsterDefs';
import { makeMegaBadge, MegaArt, stillBox } from '../megaArt';
import { megaBadge, megaFit, megaPoints, megaScale } from '../megaLook';
import { ERUPTION_MS, makeEruption } from '../eruption';
import { PROJECTILE_SCALE, attackTiming, projectileSize, projectileStyle, type ProjectileStyle, fighterBox, levelScale, STAR_TEXT_DX, STAR_TOTAL_X, STAR_TOTAL_Y, fightLayout, fightTimeline, teamDots, eruptionStyle, secretAttackTiming, giantBossLayout, nextFightSpeed, FIGHT_PACE, FIGHT2_S_MAX, BUDDY_STOMP_MS } from '../feel';
import { makeBuddy } from '../hatchArt';
import { WORLD_HEIGHT } from '../scale';
import { makeBit, makeBolt, makeBoulder, makeProjectile } from '../projectiles';
import { audioBus } from '../../audio/audio';
import { shootBend } from '../../audio/sfx';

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
  /** The world the fight is in (its colors and looks). */
  world: number;
  /** Star total before this fight (shown top-left; a win flies one more star to it). */
  stars: number;
}

const SKIP_SIZE = 130;
/** The painted speed button for 1x, 2x and 3x. */
const SPEED_ART = ['fast1', 'fast', 'fast3'];
/** A fighter grows this much while it winds up and shoots, so it is easy to see whose shot it is. */
const SHOOTER_GROW = 1.25;
const BANNER_W = 620;
const BANNER_H = 217;
const BANNER_Y = 108;
/** The crossed swords fit inside the banner's round medallion. */
const SWORDS_SIZE = 128;
/** The boulder's arc goes no higher than this. */
const LOB_TOP_Y = 270;
/** A top Mega giant's second eruption starts this long after the first, and ends with it. */
const SECOND_ERUPTION_MS = 150;
/** A giant boss is wild: his painting, a shade darker. */
const WILD_TINT = 0xa294b8;
/** A giant boss's heart bar is drawn like that of a fighter in a slot this wide. */
const GIANT_BAR_SIZE = 440;
const GIANT_BADGE_D = 120;
/** A giant boss takes many hits; he lights up at most this often, so he never strobes. */
const GIANT_FLASH_EVERY_MS = 500;
/** Baby Cosmodon's height when he hops in to stomp, and how long the hop in, the pause and the hop out take. */
const STOMPER_H = 320;
const STOMP_IN_MS = 420;
const STOMP_HOLD_MS = 180;
const STOMP_OUT_MS = BUDDY_STOMP_MS - STOMP_IN_MS - STOMP_HOLD_MS;
const GREEN = 0x4caf50;
const RED = 0xe53935;

interface Fighter {
  side: FightSide;
  kind: string;
  /** Sits at the creature's center; the wind-up hop moves it. Holds the tip-over holder and the heart bar. */
  container: Phaser.GameObjects.Container;
  /** Pivots at the creature's feet (so it tips over there) and shakes when hit. */
  holder: Phaser.GameObjects.Container;
  /** The creature picture (drawn at radius 50, scaled to fit). */
  pic: Phaser.GameObjects.Container;
  barGroup: Phaser.GameObjects.Container;
  bar: Phaser.GameObjects.Rectangle;
  barBack: Phaser.GameObjects.Rectangle;
  heart: Phaser.GameObjects.Graphics;
  stand: Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse;
  radius: number;
  size: number;
  boss: boolean;
  level: number;
  champion: boolean;
  /** A secret monster: bigger, and it attacks every enemy at once. */
  secret: boolean;
  /** Its moving picture, when there is a sheet for it (null: the still picture). */
  sprite: MonsterSprite | null;
  /** A giant's Mega level (0 for everything else). */
  mega: number;
  /** His Mega looks, and the gold badge (null for everything that is not a giant). */
  megaArt: MegaArt | null;
  badge: Phaser.GameObjects.Container | null;
  /** Bumped on every wind-up so only the latest one snaps the fighter home. */
  lunge: number;
  maxHp: number;
  hp: number;
  homeX: number;
  homeY: number;
  down: boolean;
}

/**
 * The fight, shown on top of the board in the painted style. It only plays back the events the sim already made; it
 * changes nothing. His team stands on wooden stumps on the left, the enemies on dark stumps on the right, each with a
 * chunky heart bar (no numbers). A banner at the top shows a dot for every creature still standing. The speed button
 * (1x, 2x, 3x) and, beside it, the skip button are always there. When it ends it stops itself, resumes the board and tells it the result ('fight-done').
 */
export class FightScene extends Phaser.Scene {
  private fightData!: FightSceneData;
  private data_!: GameData;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  private standLayer!: Phaser.GameObjects.Container;
  private fighterLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private resultLayer!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Container;
  private dots!: Phaser.GameObjects.Graphics;
  private starIcon!: Phaser.GameObjects.Container;
  private starText!: Phaser.GameObjects.Text;
  private skip!: Phaser.GameObjects.Container;
  private speedButton!: Phaser.GameObjects.Container;
  private speed = 1;
  private players: Fighter[] = [];
  private enemies: Fighter[] = [];
  /** False while the teams slide in; layout leaves fighters alone until then. */
  private introDone = false;
  private mode: 'fight' | 'result' | 'done' = 'fight';
  private stars = 0;
  /** Bumped when the fight is skipped, so late callbacks do nothing. */
  private generation = 0;
  /** Projectiles in flight (destroyed when they land, or all at once on skip). */
  private flying = new Set<Phaser.GameObjects.GameObject>();
  /** The one wild giant of a giant boss fight (also `enemies[0]`), or null. */
  private giant: Fighter | null = null;
  private giantFlashAt = 0;

  /** Keeps the secret monsters breathing and roaring. */
  override update(_time: number, realDelta: number): void {
    const delta = realDelta * this.time.timeScale;
    for (const f of [...this.players, ...this.enemies]) {
      f.sprite?.update(delta);
      f.megaArt?.update(delta);
    }
  }

  constructor() {
    super('Fight');
  }

  init(data: FightSceneData): void {
    this.fightData = data;
  }

  preload(): void {
    preloadWorldArt(this, this.fightData.world);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Fight');
    this.data_ = worldView(this.registry.get('data') as GameData, this.fightData.world);
    this.mode = 'fight';
    this.introDone = false;
    this.stars = this.fightData.stars;
    this.players = [];
    this.enemies = [];
    this.giant = null;
    this.giantFlashAt = 0;
    this.generation++;
    this.flying.clear();
    this.background = this.add.rectangle(0, 0, 10, 10, 0x9ccc65).setInteractive(); // also swallows taps meant for the board
    this.paintedBg = makeBackground(this, backgroundFor(this.data_, 'fight'), this.scale.width, WORLD_HEIGHT);
    this.standLayer = this.add.container(0, 0);
    this.fighterLayer = this.add.container(0, 0);
    this.fxLayer = this.add.container(0, 0);
    this.banner = this.buildBanner();
    this.dots = this.add.graphics();
    this.resultLayer = this.add.container(0, 0);
    this.starIcon = this.add.container(0, 0, [makeStar(this, 34)]);
    this.starText = this.add.text(0, 0, String(this.stars), { fontFamily: 'Arial, sans-serif', fontSize: '52px', color: '#ffffff', fontStyle: 'bold', stroke: '#5d4037', strokeThickness: 8 }).setOrigin(0, 0.5);
    this.skip = this.buildSkip();
    this.skip.setInteractive({ useHandCursor: true });
    this.skip.on('pointerdown', () => {
      audioBus.play('button');
      this.onSkip();
    });
    this.speedButton = this.add.container(0, 0).setSize(SKIP_SIZE, SKIP_SIZE);
    this.speedButton.setInteractive({ useHandCursor: true });
    this.speedButton.on('pointerdown', () => {
      audioBus.play('button');
      this.setSpeed(nextFightSpeed(this.speed));
    });
    this.setSpeed(1);
    this.buildFighters();
    this.layout();
    this.schedule();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));
  }

  // ---------------------------------------------------------------- build and layout

  /** The wooden banner with crossed swords in its medallion (plain plank when the art is missing). */
  private buildBanner(): Phaser.GameObjects.Container {
    const plank = makeUiImage(this, 'banner', BANNER_W, BANNER_H) ?? this.add.rectangle(0, 0, BANNER_W * 0.8, BANNER_H * 0.6, 0x8d6e63).setStrokeStyle(8, 0x4e342e);
    const medal = uiTexture('banner', this) ? null : this.add.circle(0, 0, 80, 0xd7b98e).setStrokeStyle(10, 0x4e342e);
    const swords = makeUiImage(this, 'swords', SWORDS_SIZE, SWORDS_SIZE * (368 / 384));
    if (swords) return this.add.container(0, 0, [plank, ...(medal ? [medal] : []), swords]);
    const sword = (angle: number): Phaser.GameObjects.Container => {
      const blade = this.add.rectangle(0, -20, 15, 100, 0xe3f2fd).setStrokeStyle(4, 0x607d8b);
      const tip = this.add.triangle(0, -83, -7.5, 13, 7.5, 13, 0, -17, 0xe3f2fd).setStrokeStyle(4, 0x607d8b);
      const guard = this.add.rectangle(0, 34, 48, 12, GOLD).setStrokeStyle(4, GOLD_EDGE);
      const grip = this.add.rectangle(0, 56, 12, 34, 0x8d5a3b).setStrokeStyle(3, INK);
      return this.add.container(0, 0, [blade, tip, guard, grip]).setAngle(angle);
    };
    return this.add.container(0, 0, [plank, ...(medal ? [medal] : []), sword(-40), sword(40)]);
  }

  /** Play the fight at this speed (the scene's clock, tweens and moving pictures) and show it on the button. */
  private setSpeed(speed: number): void {
    this.speed = speed;
    this.setClock(speed * FIGHT_PACE);
    const art = makeUiImage(this, SPEED_ART[speed - 1]!, SKIP_SIZE, SKIP_SIZE * (384 / 379)) ?? makeSkipArt(this);
    const label = this.add.text(0, SKIP_SIZE * 0.4, `${speed}x`, { fontFamily: 'Arial, sans-serif', fontSize: '40px', color: '#ffffff', fontStyle: 'bold', stroke: '#5d4037', strokeThickness: 8 }).setOrigin(0.5);
    this.speedButton.removeAll(true);
    this.speedButton.add([art, label]);
  }

  private setClock(rate: number): void {
    this.time.timeScale = rate;
    this.tweens.timeScale = rate;
  }

  /** The painted skip button (or the drawn one when there is no art). */
  private buildSkip(): Phaser.GameObjects.Container {
    const button = makeUiImage(this, 'skip', SKIP_SIZE, SKIP_SIZE * (384 / 379));
    if (!button) return makeSkipArt(this).setSize(SKIP_SIZE, SKIP_SIZE);
    return this.add.container(0, 0, [button]).setSize(SKIP_SIZE, SKIP_SIZE);
  }

  private buildFighters(): void {
    const { team, enemy, rules } = this.fightData;
    const seconds = rules.fight.fightSeconds;
    team.forEach((p) => this.players.push(this.makeFighter('player', p.kind, p.level, pieceFightPower(p, rules) * seconds, false, p.champion === true, megaOf(p))));
    enemy.enemies.forEach((e) => this.enemies.push(this.makeFighter('enemy', e.kind, e.level, e.power * seconds, e.boss, false, e.mega ?? 0)));
    if (enemy.giant) this.makeWild(this.enemies[0]!);
  }

  private makeFighter(side: FightSide, kind: string, level: number, maxHp: number, boss: boolean, champion = false, mega = 0): Fighter {
    const secret = isSecret(kind, this.fightData.rules);
    const def = secret && ART_ENABLED ? monsterDef(kind) : null;
    let sprite: MonsterSprite | null = null;
    let pic: Phaser.GameObjects.Container;
    if (def && this.textures.exists(def.key)) {
      sprite = new MonsterSprite(this, 0, 0, 1, def);
      sprite.face(side === 'player' ? 'right' : 'left');
      pic = this.add.container(0, 0, [sprite.image]);
    } else {
      pic = makeCreatureArt(this, this.data_, kind, level, 50, { boss, champion });
    }
    pic.setScale(1);
    let megaArt: MegaArt | null = null;
    let badge: Phaser.GameObjects.Container | null = null;
    if (secret) {
      const color = colorForKind(this.data_, kind);
      // A still picture's overlay goes inside the picture, so the Mega growth in `place` sizes both.
      megaArt = new MegaArt(this, { kind, mega, color, sprite, still: sprite ? undefined : stillBox(this, kind, level, 50, 1) });
      pic.addAt(megaArt.back, 0);
      pic.add(megaArt.front);
      badge = makeMegaBadge(this, 100, megaBadge(level, mega));
    }
    const holder = this.add.container(0, 0, [pic]);
    const barBack = this.add.rectangle(0, 0, 100, 20, 0xffffff).setStrokeStyle(4, 0x5d4037);
    const bar = this.add.rectangle(0, 0, 100, 20, side === 'player' ? GREEN : RED).setOrigin(0, 0.5);
    const heart = this.add.graphics();
    const barGroup = this.add.container(0, 0, [barBack, bar, heart]);
    const container = this.add.container(0, 0, badge ? [holder, barGroup, badge] : [holder, barGroup]);
    this.fighterLayer.add(container);
    const standKey = side === 'player' ? 'stand' : 'stand_enemy';
    const stand = makeUiImage(this, standKey, 100, 66) ?? this.add.ellipse(0, 0, 100, 50, side === 'player' ? 0xc8a46a : 0x4e342e).setStrokeStyle(5, 0x3e2723);
    this.standLayer.add(stand);
    return { side, kind, container, holder, pic, barGroup, bar, barBack, heart, stand, radius: 50, size: 100, boss, level, champion, secret, sprite, mega, megaArt, badge, lunge: 0, maxHp, hp: maxHp, homeX: 0, homeY: 0, down: false };
  }

  /** A giant boss: tinted wild, on a ground shadow instead of a stump. */
  private makeWild(f: Fighter): void {
    this.giant = f;
    f.sprite?.image.setTint(WILD_TINT);
    f.stand.destroy();
    f.stand = this.add.ellipse(0, 0, 100, 50, 0x1b0f0a, 0.35);
    this.standLayer.add(f.stand);
  }

  /** Put everything where it belongs for the current world width. Safe to call at any time (resize). */
  private layout(): void {
    const w = this.scale.width;
    this.background.setPosition(w / 2, WORLD_HEIGHT / 2).setSize(w, WORLD_HEIGHT);
    if (this.background.input) (this.background.input.hitArea as Phaser.Geom.Rectangle).setSize(w, WORLD_HEIGHT);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_HEIGHT);
    const l = fightLayout(w, this.players.length, this.enemies.length);
    this.place(this.players, l.player.points, l.s);
    if (this.giant) this.placeGiant(this.giant);
    else this.place(this.enemies, l.enemy.points, l.s);
    this.banner.setPosition(w / 2, BANNER_Y);
    this.updateDots();
    this.starIcon.setPosition(STAR_TOTAL_X, STAR_TOTAL_Y);
    this.starText.setPosition(STAR_TOTAL_X + STAR_TEXT_DX, STAR_TOTAL_Y);
    this.skip.setPosition(w - 20 - SKIP_SIZE / 2, 20 + SKIP_SIZE / 2);
    this.speedButton.setPosition(this.skip.x - SKIP_SIZE - 24, this.skip.y);
    this.resultLayer.setPosition(w / 2, WORLD_HEIGHT / 2);
  }

  /** Fighter i stands on slot i (bottom-center points); the creature is drawn so its feet rest on the stump. */
  private place(team: Fighter[], points: { x: number; y: number }[], s: number): void {
    team.forEach((f, i) => {
      const p = points[i];
      if (!p) return;
      const box = fighterBox(s, f.level, f.side, f.boss, f.champion);
      // makeCreatureArt draws base x levelScale (x1.1 for a champion); pick the base so the picture is box.pictureW wide.
      const mult = f.champion ? levelScale(10) * 1.1 : levelScale(f.level);
      const base = box.pictureW / mult;
      const radius = base / 1.95;
      const standCy = p.y - box.standH / 2;
      const centerY = p.y - box.centerUp;
      f.size = s;
      f.homeX = p.x;
      f.homeY = centerY;
      f.radius = radius;
      f.stand.setPosition(p.x, standCy);
      if (f.stand instanceof Phaser.GameObjects.Image) f.stand.setDisplaySize(box.standW, box.standH);
      else f.stand.setDisplaySize(box.standW, box.standH * 0.7);
      const feetOff = box.centerUp - box.feetUp; // from the creature's center down to its feet
      f.holder.setPosition(0, feetOff);
      const bh = box.barH;
      const bw = s * 0.74;
      let barBottomUp = box.barBottomUp;
      if (f.sprite) {
        // The sheet's origin is his feet, so it sits at the holder (which is at his feet on the stump).
        const def = monsterDef(f.kind)!;
        const { max } = this.data_.secret.mega;
        const scale = megaFit(s, def.anchors.bodyHeight, def.anchors.bodyWidth, f.kind === this.data_.secret.finale.id, f.mega, max).scale;
        f.sprite.setScale(scale);
        // Near the left edge he steps right a little, so his tail stays on screen and he keeps his full size.
        f.pic.setPosition(Math.max(0, def.anchors.bodyLeft * scale - p.x), 0).setScale(1);
        f.megaArt?.update(0);
        // The bar clears his crown too, but never leaves the screen.
        const crown = f.mega >= max ? megaPoints(f.kind, 'idle', 0)!.crown : null;
        const tall = crown ? Math.max(def.anchors.bodyHeight, crown.w * CROWN_ASPECT - crown.y) : def.anchors.bodyHeight;
        barBottomUp = Math.min(box.feetUp + tall * scale, p.y - box.barH - 8);
      } else {
        // A secret's still picture is drawn 1.35x as big: lift it so its feet stay on the stump.
        const lift = f.secret && hasCreatureArt(this, f.kind, f.level) ? box.pictureW * 0.175 : 0;
        const grow = f.secret ? megaScale(f.mega, this.data_.secret.mega.max) : 1;
        f.pic.setPosition(0, -(feetOff + lift) * grow).setScale((radius / 50) * grow);
        if (lift) barBottomUp = box.feetUp + box.pictureW * 1.27 * grow;
        // Mega 8's crown sits above the still picture: the bar goes over it, but never off the screen.
        if (f.secret && f.mega >= this.data_.secret.mega.max) barBottomUp = Math.min(barBottomUp + box.pictureW * 0.3, p.y - box.barH - 8);
        f.megaArt?.update(0);
      }
      if (f.badge) {
        const d = s * 0.34;
        f.badge.setPosition(s * 0.34, feetOff - d * 0.35).setScale(d / 100);
      }
      f.barGroup.setPosition(0, -(barBottomUp + bh / 2 - box.centerUp));
      this.drawBar(f, bw, bh);
      if (this.introDone) f.container.setPosition(p.x, centerY);
    });
  }

  /** The bar's back and heart at its size, then its fill. */
  private drawBar(f: Fighter, bw: number, bh: number): void {
    this.setBox(f.barBack, bw, bh);
    f.barBack.setStrokeStyle(Math.max(3, bh * 0.2), 0x5d4037);
    f.bar.setPosition(-bw / 2, 0);
    const hr = bh * 0.62;
    const hc = f.side === 'player' ? GREEN : RED;
    f.heart.clear().lineStyle(Math.max(2, bh * 0.12), 0xffffff).fillStyle(hc);
    const hx = -bw / 2;
    for (const dx of [-hr * 0.5, hr * 0.5]) {
      f.heart.fillCircle(hx + dx, -hr * 0.2, hr * 0.55);
      f.heart.strokeCircle(hx + dx, -hr * 0.2, hr * 0.55);
    }
    f.heart.fillTriangle(hx - hr * 1.02, -hr * 0.05, hx + hr * 1.02, -hr * 0.05, hx, hr * 1.1);
    this.updateBar(f);
  }

  /**
   * A giant boss stands alone, huge, feet on the ground, facing left. His container sits at the middle of his body (what
   * the shots aim at); the bar and the badge go over his head (and crown).
   */
  private placeGiant(f: Fighter): void {
    // Without a sheet, his still picture stands in as a square body.
    const anchors = monsterDef(f.kind)?.anchors ?? { bodyHeight: 100, bodyWidth: 100, bodyLeft: 50 };
    const at = giantBossLayout(this.scale.width, anchors.bodyHeight, anchors.bodyWidth, anchors.bodyLeft);
    f.homeX = at.centerX;
    f.homeY = at.centerY;
    f.size = GIANT_BAR_SIZE;
    f.radius = 100;
    const feet = at.feetY - at.centerY;
    f.holder.setPosition(0, feet);
    let tall = at.height;
    if (f.sprite) {
      f.sprite.setScale(at.scale);
      f.pic.setPosition(at.feetX - at.centerX, 0).setScale(1);
      const crown = f.mega >= this.data_.secret.mega.max ? megaPoints(f.kind, 'idle', 0)!.crown : null;
      if (crown) tall = Math.max(tall, (crown.w * CROWN_ASPECT - crown.y) * at.scale);
    } else {
      // The still picture is drawn about 2.95 radii across, its feet 0.45 of that below its middle.
      const size = at.height / 0.87;
      f.pic.setPosition(0, -size * 0.45).setScale(size / (50 * 2.95));
    }
    f.megaArt?.update(0);
    f.stand.setPosition(at.centerX, at.feetY - 6);
    f.stand.setDisplaySize(at.width * 0.9, 90);
    const bw = f.size * 0.74;
    const bh = f.size * 0.13;
    const barY = at.feetY - tall - bh / 2 - 16 - at.centerY;
    f.barGroup.setPosition(0, barY);
    f.badge?.setPosition(bw / 2 + GIANT_BADGE_D * 0.62, barY).setScale(GIANT_BADGE_D / 100);
    this.drawBar(f, bw, bh);
    if (this.introDone) f.container.setPosition(at.centerX, at.centerY);
  }

  /** Resize a shape and refresh its origin (Phaser keeps the old origin offset after setSize, which shifted the bars). */
  private setBox(r: Phaser.GameObjects.Rectangle, w: number, h: number): void {
    r.setSize(w, h);
    r.updateDisplayOrigin();
  }

  private updateBar(f: Fighter): void {
    const bw = f.size * 0.74;
    const ratio = Math.max(0, Math.min(1, f.hp / f.maxHp));
    this.setBox(f.bar, Math.max(1, (bw - 6) * ratio), Math.max(10, f.size * 0.13 - 6));
    f.bar.setX(-bw / 2 + 3);
    f.bar.setVisible(ratio > 0);
  }

  /** One dot per creature still standing: green on the left banner plank for his team, red on the right for the enemies. */
  private updateDots(): void {
    const g = this.dots;
    g.clear();
    const cx = this.scale.width / 2;
    const k = BANNER_W / 567;
    const edgeIn = 98.5 * k;
    const edgeOut = 213.5 * k;
    const centerY = BANNER_Y - 3 * k;
    for (const [team, sign, color] of [[this.players, -1, GREEN], [this.enemies, 1, RED]] as [Fighter[], number, number][]) {
      const { total, lit } = teamDots(team.length, team.filter((f) => !f.down).length);
      if (total === 0) continue;
      const perRow = total <= 5 ? total : 5;
      const rows = Math.ceil(total / perRow);
      const spacing = Math.min(34, (edgeOut - edgeIn) / perRow);
      const r = Math.min(14, spacing * 0.42);
      const midX = cx + sign * ((edgeIn + edgeOut) / 2);
      for (let i = 0; i < total; i++) {
        const row = Math.floor(i / perRow);
        const inRow = row === rows - 1 ? total - row * perRow : perRow;
        const col = i % perRow;
        const x = midX + sign * (col - (inRow - 1) / 2) * spacing;
        const y = centerY + (row - (rows - 1) / 2) * spacing * 0.95;
        if (i < lit) g.fillStyle(color).fillCircle(x, y, r).lineStyle(3, 0xffffff).strokeCircle(x, y, r);
        else g.fillStyle(0x4e342e).fillCircle(x, y, r).lineStyle(2, 0x3e2723).strokeCircle(x, y, r);
      }
    }
  }

  /** Upright, full-health look for a fighter (also after a skip or a too-weak result). */
  private standUp(f: Fighter): void {
    this.tweens.killTweensOf(f.holder);
    this.tweens.killTweensOf(f.barGroup);
    f.down = false;
    f.hp = f.maxHp;
    f.holder.setAngle(0).setAlpha(1).setX(0);
    f.sprite?.play('idle');
    f.barGroup.setAlpha(1).setVisible(true);
    f.badge?.setAlpha(1);
    this.updateBar(f);
  }

  // ---------------------------------------------------------------- the fight

  /** Intro, then every hit one at a time, then the result, all on the timeline from fightTimeline. */
  private schedule(): void {
    const { fight } = this.fightData;
    const enemyHp = this.enemies.map((f, i) => f.maxHp - (fight.stomp?.[i] ?? 0));
    const timeline = fightTimeline(fight.events, fight.ticks, { player: this.players.map((f) => f.maxHp), enemy: enemyHp }, (side, from) => this.team(side)[from]?.secret === true);
    // With the opening stomp everything after the intro happens that much later.
    const wait = fight.stomp ? BUDDY_STOMP_MS : 0;
    const gen = this.generation;
    this.playIntro(timeline.attackMs);
    for (const step of timeline.steps) {
      this.time.delayedCall(step.atMs + wait, () => {
        if (gen !== this.generation || this.mode !== 'fight') return;
        if (step.volley) this.playVolley(step.volley, timeline.attackMs);
        else if (step.event.type === 'hit') this.playHit(step.event, timeline.attackMs);
        else this.playDown(step.event);
      });
    }
    this.time.delayedCall(timeline.totalMs + wait, () => {
      if (gen === this.generation && this.mode === 'fight') this.showResult();
    });
  }

  private team(side: FightSide): Fighter[] {
    return side === 'player' ? this.players : this.enemies;
  }

  /** Both teams slide in from their screen edges, then do a little bounce facing each other. */
  private playIntro(attackMs: number): void {
    const w = this.scale.width;
    const gen = this.generation;
    const all = this.giant ? this.players : [...this.players, ...this.enemies];
    if (this.giant) this.giantEnters(this.giant);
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
      const stomp = this.fightData.fight.stomp;
      if (stomp) this.playStomp(stomp, attackMs);
    });
  }

  /**
   * Baby Cosmodon hops in at the front of his team, lands with one big stomp that hurts every enemy, and hops out again.
   * He lives in the effects layer, so a skip takes him away with everything else.
   */
  private playStomp(damage: number[], attackMs: number): void {
    const gen = this.generation;
    const from = -STOMPER_H;
    const to = this.scale.width / 2;
    const ground = Math.max(...this.players.map((f) => f.homeY + f.holder.y));
    const baby = makeBuddy(this, this.data_.full, 'thumpadon_star', STOMPER_H).setPosition(from, ground);
    this.fxLayer.add(baby);
    /** Two hops from `a` to `b`, the second one high. */
    const hop = (a: number, b: number, duration: number, onComplete: () => void): void => {
      const track = { t: 0 };
      this.tweens.add({
        targets: track,
        t: 1,
        duration,
        onUpdate: () => {
          if (!baby.scene) return;
          const t = track.t;
          baby.setPosition(a + (b - a) * t, ground - Math.abs(Math.sin(t * Math.PI * 2)) * (t < 0.5 ? 60 : 140));
        },
        onComplete,
      });
    };
    hop(from, to, STOMP_IN_MS, () => {
      if (gen !== this.generation) return;
      baby.setPosition(to, ground);
      audioBus.play('stomp');
      this.cameras.main.shake(260, 0.009);
      this.tweens.add({ targets: baby, scaleY: 0.85, scaleX: 1.12, duration: STOMP_HOLD_MS / 2, yoyo: true });
      for (let i = 0; i < 8; i++) {
        const side = i < 4 ? -1 : 1;
        const dust = this.add.circle(to + side * (60 + (i % 4) * 40), ground - 12, 24 + (i % 3) * 9, 0xd7ccc8, 0.8);
        this.fly(dust, side * 90, -30 - (i % 4) * 18, 420, { scale: 1.6 });
      }
      this.enemies.forEach((f, i) => this.hurt(f, damage[i] ?? 0, attackMs));
      this.time.delayedCall(STOMP_HOLD_MS, () => {
        if (gen !== this.generation) return;
        hop(to, from, STOMP_OUT_MS, () => baby.destroy());
      });
    });
  }

  /** A giant boss stomps in from the right and roars, all within the usual intro. */
  private giantEnters(f: Fighter): void {
    const gen = this.generation;
    f.container.setPosition(this.scale.width * 1.35, f.homeY);
    f.sprite?.play('stomp', { rate: 1.3 });
    this.tweens.add({
      targets: f.container,
      x: f.homeX,
      duration: 500,
      ease: 'Quad.Out',
      onComplete: () => {
        if (gen !== this.generation) return;
        audioBus.play('roar');
        this.cameras.main.shake(260, 0.009);
        f.sprite?.play('roar', { rate: 1.2 });
        const y = f.homeY + f.holder.y;
        for (let i = 0; i < 10; i++) {
          const side = i < 5 ? -1 : 1;
          const dust = this.add.circle(f.homeX + side * (90 + (i % 5) * 50), y - 12, 26 + (i % 3) * 10, 0xd7ccc8, 0.8);
          this.fly(dust, side * 90, -30 - (i % 4) * 18, 420, { scale: 1.6 });
        }
      },
    });
  }

  /**
   * The attacker grows and leans back a little (it never leaves its stand), then shoots its element at the target and
   * settles again. When the shot lands the target shakes, flashes and loses health, with a burst.
   */
  private playHit(ev: Extract<FightEvent, { type: 'hit' }>, attackMs: number): void {
    const attacker = this.team(ev.side)[ev.from];
    const target = this.team(ev.side === 'player' ? 'enemy' : 'player')[ev.to];
    if (!attacker || !target) return;
    const at = this.aimAt(target, ev.from);
    const dist = Math.hypot(at.x - attacker.homeX, at.y - attacker.homeY);
    const hybrid = this.data_.creatures.hybrids.find((h) => h.id === attacker.kind);
    const style = projectileStyle(attacker.kind, hybrid?.parents);
    const timing = attackTiming(dist, style.shape === 'bolt');
    const gen = this.generation;
    const shotBend = shootBend(attacker.kind);
    const id = ++attacker.lunge;
    if (!attacker.down) {
      const back = attacker.side === 'player' ? -1 : 1; // toward its own side
      this.tweens.killTweensOf(attacker.container);
      attacker.container.setPosition(attacker.homeX, attacker.homeY).setScale(1);
      this.fighterLayer.bringToTop(attacker.container);
      this.tweens.add({
        targets: attacker.container,
        x: attacker.homeX + back * attacker.size * 0.1,
        y: attacker.homeY - attacker.size * 0.08,
        scale: SHOOTER_GROW,
        duration: timing.windupMs * 0.8,
        ease: 'Back.Out',
      });
    }
    this.time.delayedCall(timing.windupMs, () => {
      if (gen !== this.generation) return;
      audioBus.play('shoot', shotBend);
      if (attacker.lunge === id) this.settleShooter(attacker, timing.flightMs);
      this.shoot(attacker, at, style, timing.flightMs, gen, () => this.impact(attacker, target, at, style, ev, attackMs));
    });
  }

  /** After its shot a fighter stays big for a moment, then goes back to its place and size. */
  private settleShooter(f: Fighter, flightMs: number): void {
    this.tweens.killTweensOf(f.container);
    this.tweens.add({
      targets: f.container,
      x: f.homeX,
      y: f.homeY,
      scale: 1,
      delay: flightMs * 0.5,
      duration: flightMs * 0.5,
      ease: 'Sine.InOut',
      onComplete: () => f.container.setPosition(f.homeX, f.homeY).setScale(1),
    });
  }

  /** Where a shot lands: the middle of the target. A giant boss is so big that each attacker gets its own spot on him. */
  private aimAt(target: Fighter, from: number): { x: number; y: number } {
    if (target !== this.giant) return { x: target.homeX, y: target.homeY };
    return { x: target.homeX + (((from * 5) % 9) - 4) * 42, y: target.homeY + (((from * 3) % 7) - 3) * 48 };
  }

  /**
   * A secret monster's one attack: he glows and roars (sped up to fit a fight tick), lobs one big boulder from his mouth
   * at the frame the roar releases, and where it bursts the ground erupts under every target at once. A roar still
   * playing from the attack before is left to finish; only the boulder is lobbed.
   */
  private playVolley(hits: Extract<FightEvent, { type: 'hit' }>[], attackMs: number): void {
    const side = hits[0]!.side;
    const attacker = this.team(side)[hits[0]!.from];
    const foes = this.team(side === 'player' ? 'enemy' : 'player');
    const aimed = hits.flatMap((ev) => (foes[ev.to] ? [{ ev, target: foes[ev.to]! }] : []));
    if (!attacker || aimed.length === 0) return;
    const def = monsterDef(attacker.kind);
    const timing = secretAttackTiming(def?.anchors.actions.roar?.release ?? 2, def?.actions.roar.fps ?? 6);
    const color = colorForKind(this.data_, attacker.kind);
    const gen = this.generation;
    if (!attacker.down) {
      audioBus.play('roar');
      this.glow(attacker, color);
      if (attacker.sprite?.current !== 'roar') {
        if (attacker.sprite) attacker.sprite.play('roar', { rate: timing.rate });
        else this.tweens.add({ targets: attacker.pic, scaleX: attacker.pic.scaleX * 1.12, duration: timing.releaseMs, yoyo: true });
      }
    }
    this.time.delayedCall(timing.releaseMs, () => {
      if (gen !== this.generation) return;
      this.lob(attacker, aimed.map((a) => a.target), color, timing.flightMs, () => {
        audioBus.play('hit');
        for (const { ev, target } of aimed) {
          makeEruption(this, this.fxLayer, eruptionStyle(attacker.kind), color, target.homeX, target.homeY + target.holder.y, Math.min(target.size, FIGHT2_S_MAX));
          this.hurt(target, ev.damage, attackMs);
        }
        // A giant at the top Mega level: a second, bigger eruption a moment later (pictures only).
        if (attacker.mega >= this.data_.secret.mega.max) {
          this.time.delayedCall(SECOND_ERUPTION_MS, () => {
            if (gen !== this.generation) return;
            for (const { target } of aimed) {
              makeEruption(this, this.fxLayer, eruptionStyle(attacker.kind), color, target.homeX, target.homeY + target.holder.y, Math.min(target.size, FIGHT2_S_MAX) * 1.4, ERUPTION_MS - SECOND_ERUPTION_MS);
            }
          });
        }
      });
    });
  }

  /** A soft light in his colour behind him while he roars. */
  private glow(f: Fighter, color: number): void {
    const glow = this.add.circle(f.homeX, f.homeY + f.holder.y - f.size * 0.65, f.size * 0.75, color, 0.45).setScale(0.4);
    this.standLayer.add(glow);
    this.flying.add(glow);
    this.tweens.add({
      targets: glow,
      scale: 1.15,
      alpha: 0,
      duration: 450,
      ease: 'Quad.Out',
      onComplete: () => {
        this.flying.delete(glow);
        glow.destroy();
      },
    });
  }

  /** One big boulder in a high arc from his mouth to the middle of the targets, where it bursts and `landed` runs. */
  private lob(attacker: Fighter, targets: Fighter[], color: number, flightMs: number, landed: () => void): void {
    const gen = this.generation;
    const feet = { x: attacker.homeX, y: attacker.homeY + attacker.holder.y };
    const mouth = attacker.sprite?.launchPoint() ?? { x: attacker.size * 0.35, y: -attacker.size * 0.8 };
    const x1 = feet.x + attacker.pic.x + mouth.x;
    const y1 = feet.y + mouth.y;
    const x2 = targets.reduce((sum, t) => sum + t.homeX, 0) / targets.length;
    const y2 = targets.reduce((sum, t) => sum + t.homeY, 0) / targets.length;
    // A high lob, but its top stays under the banner.
    const arc = Math.max(40, Math.min(300, Math.abs(x2 - x1) * 0.3, (y1 + y2) / 2 - LOB_TOP_Y));
    // A giant boss's boulder is sized for the creatures it is aimed at, not for him.
    const d = attacker === this.giant ? Math.min(170, Math.max(110, targets[0]!.size)) : Math.max(70, attacker.size * 0.5);
    const boulder = makeBoulder(this, color, d).setPosition(x1, y1).setScale(0.4);
    this.fxLayer.add(boulder);
    this.flying.add(boulder);
    const track = { t: 0 };
    let last = 0;
    this.tweens.add({
      targets: track,
      t: 1,
      duration: flightMs,
      onUpdate: () => {
        if (!boulder.scene) return;
        const t = track.t;
        boulder.setPosition(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - Math.sin(Math.PI * t) * arc);
        boulder.setScale(Math.min(1, 0.4 + t * 2)).setRotation(t * 5);
        const k = Math.floor(t * 8);
        if (k === last) return;
        last = k;
        this.fly(this.add.circle(boulder.x, boulder.y, d * 0.22, color, 0.7), 0, d * 0.3, 260, { scale: 0.2 });
      },
      onComplete: () => {
        this.flying.delete(boulder);
        boulder.destroy();
        if (gen !== this.generation) return;
        this.burst(x2, y2, d * 0.9, color, true);
        landed();
      },
    });
  }

  /** Fly a projectile (or flash a bolt) from attacker to target, destroy it on landing, then call `landed`. */
  private shoot(attacker: Fighter, at: { x: number; y: number }, style: ProjectileStyle, flightMs: number, gen: number, landed: () => void): void {
    const x1 = attacker.homeX;
    const y1 = attacker.homeY;
    const x2 = at.x;
    const y2 = at.y;
    const big = projectileSize(attacker.radius, attacker.champion, attacker.boss);
    const track = { t: 0 };
    if (style.shape === 'bolt') {
      const bolt = makeBolt(this, style, x1, y1, x2, y2, big * 0.45);
      this.fxLayer.add(bolt);
      this.flying.add(bolt);
      this.tweens.add({
        targets: track,
        t: 1,
        duration: flightMs,
        onUpdate: () => bolt.setAlpha(track.t < 0.7 ? 1 : 1 - (track.t - 0.7) / 0.3),
        onComplete: () => {
          this.flying.delete(bolt);
          bolt.destroy();
          if (gen === this.generation) landed();
        },
      });
      return;
    }
    const proj = makeProjectile(this, style, big);
    const obj = proj.obj;
    if (attacker.champion) obj.addAt(this.add.circle(0, 0, big * 0.95, GOLD, 0.4), 0);
    obj.setPosition(x1, y1);
    this.fxLayer.add(obj);
    this.flying.add(obj);
    const arc = Math.min(90, Math.hypot(x2 - x1, y2 - y1) * 0.14);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    if (proj.faces) obj.setRotation(ang);
    let lastTrail = -1;
    const steps = Math.max(1, Math.round(flightMs / 35));
    this.tweens.add({
      targets: track,
      t: 1,
      duration: flightMs,
      ease: 'Sine.In',
      onUpdate: () => {
        if (!obj.scene) return;
        const t = track.t;
        const x = x1 + (x2 - x1) * t;
        const y = y1 + (y2 - y1) * t - Math.sin(Math.PI * t) * arc;
        obj.setPosition(x, y);
        if (proj.spin) obj.rotation += proj.spin * 0.016;
        const k = Math.floor(t * steps);
        if (k !== lastTrail) {
          lastTrail = k;
          const bit = makeBit(this, style, x - Math.cos(ang) * big * 0.4, y - Math.sin(ang) * big * 0.4, big * 0.28, k);
          const drift = style.trail === 'rain' ? [0, big * 0.9] : [Phaser.Math.Between(-12, 12) - Math.cos(ang) * 14, Phaser.Math.Between(-12, 12) - Math.sin(ang) * 14];
          this.fly(bit, drift[0]!, drift[1]!, 260, { scale: 0.3 });
        }
      },
      onComplete: () => {
        this.flying.delete(obj);
        obj.destroy();
        if (gen === this.generation) landed();
      },
    });
  }

  /** The shot has landed: health drops, the target shakes and flashes, and an element-coloured burst goes off. */
  private impact(attacker: Fighter, target: Fighter, at: { x: number; y: number }, style: ProjectileStyle, ev: Extract<FightEvent, { type: 'hit' }>, attackMs: number): void {
    audioBus.play('hit');
    this.hurt(target, ev.damage, attackMs);
    const { x, y } = at;
    this.burst(x, y, target.radius * PROJECTILE_SCALE, style.burst, ev.strong);
    const n = ev.strong ? 12 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      const reach = target.radius * PROJECTILE_SCALE * (ev.strong ? 1.9 : 1.4);
      const bit = makeBit(this, style, x, y, target.radius * 0.3 * PROJECTILE_SCALE, i);
      this.fly(bit, Math.cos(a) * reach, Math.sin(a) * reach + target.radius * 0.3, 420, { scale: 0.4 });
    }
    if (ev.strong) this.strongEffect(attacker.kind, x, y, target.radius);
    else this.puff(x, y, target.radius);
  }

  /** Health drops and, if still standing, the target shakes and flashes. */
  private hurt(target: Fighter, damage: number, attackMs: number): void {
    target.hp -= damage;
    this.updateBar(target);
    if (target.down) return;
    this.tweens.killTweensOf(target.holder);
    target.holder.setX(0);
    this.tweens.add({ targets: target.holder, x: target === this.giant ? 12 : target.size * 0.08, duration: Math.min(50, attackMs * 0.08), yoyo: true, repeat: 2, onComplete: () => target.holder.setX(0) });
    if (target === this.giant) this.flashGiant(target);
    else this.flashPicture(target.pic);
  }

  /** A hit on a giant boss shows his true colors for a moment (a white silhouette that big would be far too much). */
  private flashGiant(f: Fighter): void {
    const image = f.sprite?.image;
    if (!image || this.time.now < this.giantFlashAt) return;
    this.giantFlashAt = this.time.now + GIANT_FLASH_EVERY_MS;
    image.clearTint();
    this.time.delayedCall(120, () => {
      if (image.scene) image.setTint(WILD_TINT);
    });
  }

  private playDown(ev: Extract<FightEvent, { type: 'down' }>): void {
    const f = this.team(ev.side)[ev.index];
    if (!f) return;
    f.down = true;
    f.hp = 0;
    this.updateBar(f);
    this.updateDots();
    this.tweens.killTweensOf(f.holder);
    f.holder.setX(0);
    // Tips over onto its back (away from the middle) and fades; the stand stays.
    // A giant boss is too big to tip over: he sags and fades away, shadow and all.
    if (f === this.giant) this.tweens.add({ targets: [f.holder, f.stand], alpha: 0, duration: 800, ease: 'Quad.In' });
    this.tweens.add({ targets: f.holder, ...this.downPose(f), duration: f === this.giant ? 800 : 450, ease: 'Quad.In' });
    this.tweens.add({ targets: f.barGroup, alpha: 0, duration: 250, onComplete: () => f.barGroup.setVisible(false) });
    if (f.badge) this.tweens.add({ targets: f.badge, alpha: 0, duration: 250 });
  }

  /** How a beaten fighter ends up. */
  private downPose(f: Fighter): { angle: number; scaleY: number; alpha: number } {
    if (f === this.giant) return { angle: 6, scaleY: 0.75, alpha: 0 };
    return { angle: f.side === 'player' ? -80 : 80, scaleY: 1, alpha: 0 };
  }

  /** A big star-shaped spark where an attack lands: white core, a colored star behind it, spikes flying out. */
  private burst(x: number, y: number, r: number, color: number, strong: boolean): void {
    const big = r * (strong ? 1.5 : 1.15);
    const outer = this.add.star(x, y, 8, big * 0.45, big, color).setStrokeStyle(Math.max(3, r * 0.06), 0xffffff);
    const inner = this.add.star(x, y, 8, big * 0.25, big * 0.62, 0xfffde7);
    for (const o of [outer, inner]) {
      this.fxLayer.add(o);
      o.setScale(0.3).setAngle(Phaser.Math.Between(0, 45));
      this.expire(o, 400);
      this.tweens.add({ targets: o, scale: 1, angle: o.angle + 40, alpha: 0, duration: 300, ease: 'Quad.Out', onComplete: () => o.destroy() });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      this.fly(this.add.star(x, y, 4, r * 0.05, r * 0.16, 0xfff59d), Math.cos(a) * big * 1.1, Math.sin(a) * big * 1.1, 320);
    }
  }

  /** A quick white flash of the target's picture (tint, cleared after 120 ms). */
  private flashPicture(dot: Phaser.GameObjects.Container): void {
    const pics = dot.list.filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image && o.name !== 'crown' && o.name !== DECO);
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
      case 'ice':
        ring(8, (a, i) => this.add.triangle(x, y, -r * 0.1, r * 0.22, r * 0.1, r * 0.22, 0, -r * 0.3, i % 2 ? 0xffffff : 0x81d4fa).setStrokeStyle(3, 0x0277bd).setRotation(a + Math.PI / 2), reach, r * 0.4, 500);
        break;
      case 'crystal':
        ring(8, (a, i) => this.add.polygon(x, y, [0, -r * 0.3, r * 0.13, 0, 0, r * 0.3, -r * 0.13, 0], i % 2 ? 0xfbdcf4 : 0xe57bc8).setStrokeStyle(3, 0x6a1b9a).setRotation(a + Math.PI / 2), reach, r * 0.4, 500);
        break;
      case 'moon':
        ring(8, (_a, i) => this.add.star(x, y, 5, r * 0.12, r * (i % 2 ? 0.22 : 0.32), i % 2 ? 0xfff8d6 : 0xffd54f).setStrokeStyle(3, 0x3949ab), reach, r * 0.4, 500);
        break;
      case 'star':
        ring(8, (_a, i) => this.add.star(x, y, 5, r * 0.13, r * (i % 2 ? 0.24 : 0.34), i % 2 ? 0xb388ff : 0xffd54f).setStrokeStyle(3, 0x4527a0), reach, r * 0.4, 500);
        break;
      case 'robot':
        ring(8, (a, i) => this.add.rectangle(x, y, r * 0.24, r * 0.24, i % 2 ? 0x29b6f6 : 0x90a4ae).setStrokeStyle(3, 0x37474f).setAngle(a * 57), reach, r * 0.4, 500);
        break;
      case 'candy':
        ring(8, (a, i) => this.add.rectangle(x, y, r * 0.11, r * 0.3, [0xf06292, 0xffd54f, 0x4fc3f7, 0xffffff][i % 4]!).setStrokeStyle(3, 0x880e4f).setAngle(a * 57 + 90), reach, r * 0.4, 500);
        break;
      case 'space':
        ring(8, (a, i) => this.add.circle(x, y, r * (i % 2 ? 0.14 : 0.1), i % 2 ? 0xcfd8dc : 0xfff8e1).setStrokeStyle(3, 0x455a64), reach, r * 0.4, 560);
        break;
      case 'sun':
        ring(10, (a, i) => this.add.triangle(x, y, -r * 0.09, r * 0.16, r * 0.09, r * 0.16, 0, -r * 0.26, i % 2 ? 0xffd54f : 0xff7043).setStrokeStyle(3, 0xbf360c).setRotation(a + Math.PI / 2), reach, r * 0.5, 520);
        break;
      case 'mars':
        ring(8, (a, i) => this.add.rectangle(x, y, r * 0.22, r * 0.18, i % 2 ? 0xd84315 : 0x8d3b1f).setStrokeStyle(3, 0x4e1f0e).setAngle(a * 57), reach, r * 0.5, 520);
        break;
      case 'saturn':
        ring(10, (a, i) => this.add.circle(x, y, r * 0.13).setStrokeStyle(4, i % 2 ? 0xffd54f : 0x7e57c2), reach, r * 0.5, 540);
        break;
      case 'dino':
        ring(8, (a, i) => this.add.triangle(x, y, -r * 0.12, r * 0.2, r * 0.12, r * 0.2, 0, -r * 0.28, i % 2 ? 0xfff3d6 : 0xaeea00).setStrokeStyle(3, 0x6d4c41).setRotation(a + Math.PI / 2), reach, r * 0.5, 500);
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
      this.cameras.main.resetFX();
      this.giant?.sprite?.image.setTint(WILD_TINT);
      for (const o of this.flying) o.destroy();
      this.flying.clear();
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
    this.fightData.fight.stomp?.forEach((damage, i) => {
      const f = this.enemies[i];
      if (f) f.hp -= damage;
    });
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
      const pose = f.down ? this.downPose(f) : { angle: 0, scaleY: 1, alpha: 1 };
      f.holder.setX(0).setAngle(pose.angle).setScale(1, pose.scaleY).setAlpha(pose.alpha);
      if (f === this.giant) f.stand.setAlpha(pose.alpha);
      f.barGroup.setAlpha(f.down ? 0 : 1).setVisible(!f.down);
      f.badge?.setAlpha(f.down ? 0 : 1);
      f.container.setPosition(f.homeX, f.homeY).setScale(1).setAlpha(1);
      f.sprite?.play('idle');
    }
    this.updateDots();
  }

  private showResult(): void {
    this.mode = 'result';
    this.setClock(1); // the stars always get their full moment
    this.speedButton.setVisible(false);
    const gen = this.generation;
    const win = this.fightData.fight.result === 'win';
    audioBus.play(win ? 'win' : 'lose');
    if (win) {
      // Fighters take a step back so the stars are the main thing on screen.
      this.tweens.add({ targets: this.fighterLayer, alpha: 0.35, duration: 250 });
      this.winAnimation(gen);
    } else {
      // Nobody is "beaten": the whole team is back on its feet, full of health, for a happy hop.
      for (const f of this.players) {
        this.tweens.killTweensOf(f.container);
        this.standUp(f);
        f.container.setPosition(f.homeX, f.homeY).setScale(1).setAlpha(1);
      }
      this.updateDots();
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
    const glow = this.add.circle(0, 0, 260, 0xfff59d, 0.45).setScale(0.1);
    this.resultLayer.add(glow);
    this.tweens.add({ targets: glow, scale: 1, duration: 600, ease: 'Back.Out' });
    const big = makeStar(this, 190).setScale(0.1);
    this.resultLayer.add(big);
    this.tweens.add({ targets: big, scale: 1, angle: 360, duration: 650, ease: 'Back.Out' });
    // After a moment the big star flies to the star total.
    this.time.delayedCall(1100, () => {
      if (gen !== this.generation) return;
      burst.forEach((s) => this.tweens.add({ targets: s, alpha: 0, scale: 0.2, duration: 250 }));
      this.tweens.add({ targets: glow, alpha: 0, duration: 250 });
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
    const eggPic = makePropImage(this, 'egg_lucky', 380);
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
    audioBus.setTrack('meadow');
    this.scene.stop();
    this.scene.resume('Board');
    board.events.emit('fight-done', result);
  }
}
