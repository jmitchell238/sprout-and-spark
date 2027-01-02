import Phaser from 'phaser';
import { today } from '../../platform/today';
import { setSafe } from '../../platform/update';
import type { Creature, GameData } from '../../data/schema';
import { backgroundFor, backingColor, uiFor, worldView } from '../../data/worlds';
import {
  canTap,
  createBoard,
  creaturesMade,
  dragMerge,
  moveTo,
  emptyCount,
  giftLuckyEgg,
  championKinds,
  megaOf,
  megaReached,
  isStuck,
  rescueBoard,
  sell,
  gridForFightLevel,
  isSecret,
  resizeBoard,
  savedLucky,
  spawnEggs,
  tapMerge,
  updateBest,
  type BestLevels,
  type Board,
  type BoardEvent,
  type Piece,
} from '../../sim/board';
import { MonsterSprite } from '../anim/MonsterSprite';
import { staleViews, viewKey } from '../boardViews';
import { animate, breathe, idle, stopActionTweens } from '../idle';
import { css, tryStamp, type Stamp } from '../stamps';
import { monsterDef } from '../anim/monsterDefs';
import { playSecretEntrance } from '../secretEntrance';
import { growStill, MegaArt, stillBox } from '../megaArt';
import { playMegaFinale } from '../megaFinale';
import { feedTimeline, megaBadge, megaFit, megaScale } from '../megaLook';
import { claimGift, giftReady } from '../../save/gift';
import { bossCoins, bossEggs, bringsMatch, eggReady, extraCoins, fightStomp, hatchesTwo, levelEggs, luckyRules, sellCoins } from '../../save/hatch';
import { restoreLost } from '../../save/places';
import { collectFriend, friendReward, swapFriend, updateFriends } from '../../save/friends';
import { isDone, type Action } from '../../sim/requests';
import { buildFriendCard, FriendStrip } from '../friends';
import { BUDDY_H, buddySpot, makeBuddy, makeRainbowEgg, RAINBOW_H } from '../hatchArt';
import { wishPicture, wishRecipe } from '../friendModel';
import type { SaveStore } from '../../save/saveStore';
import { defaultSave, type SaveData } from '../../save/types';
import { mulberry32 } from '../../sim/rng';
import { enemyTeamFor, giantsUnlocked, simulateFight, teamStrength, type EnemyTeam } from '../../sim/fight';
import { afterLosses, fightCoins, rulesFromData, type FightRules } from '../../sim/rules';
import { ART_ENABLED, makeBackground, fitBackground, makeUiImage, makeUiSlice, sizeUiSlice, uiTexture, preloadBabies, preloadWorldArt } from '../art';
import { BOOK_ART, FACE_ART, SWORD_ART, colorForKind, makeCreatureArt, makeBookArt, makeFaceArt, makeMapArt, MAP_ART, makeShopArt, SHOP_ART, makePropImage, makeStar, makeSwordArt, makeCoin, makeJarArt, JAR_ART_W, JAR_ART_H } from '../draw';
import type { FightSceneData } from './FightScene';
import {
  boardLayout,
  giftHop,
  GIFT_ART_H,
  GIFT_ART_W,
  tugLayout,
  STAR_TEXT_DX,
  RIBBON_ICON_R,
  RIBBON_NUM_STYLE,
  RIBBON_PICTURE_H,
  TUG_SHELF_H,
  RIBBON_Y,
  COIN_TEXT_DX,
  cellAtPoint,
  cellCenter,
  chainSquashBoost,
  exceedsDragThreshold,
  hatchTimings,
  hybridParents,
  newlyFound,
  revealLayout,
  REVEAL_BOUNCE_MS,
  REVEAL_GROW_MS,
  REVEAL_MS,
  REVEAL_SHRINK_MS,
  type FoundCreature,
  HOP_MIX_MS,
  LAND_POP_MS,
  planAnimation,
  stepDurations,
  type AnimStep,
  type HatchTiming,
  type GridLayout,
  levelScale,
  FRAME_PAD,
  RIBBON_RIGHT,
  TUG_FIST,
  TUG_GIANT,
  TUG_TEXT_W,
  shortNumber,
  tugShare,
  type Rect,
  type TugLayout,
} from '../feel';
import { WORLD_HEIGHT } from '../scale';
import { drawGear, makeDisc } from '../ui';
import { audioBus } from '../../audio/audio';

const EGG_R = 150;
/** Wooden frame picture: untouched border (picture pixels, plank plus leafy corner block) and the scale it is drawn at. The plank is about 80 px thick in the picture. */
const FRAME_MARGIN = 120;
const FRAME_SCALE = 0.6;
/** Ribbon and shelf pictures: the rounded, leafy end caps (picture pixels) stay unstretched; the middle stretches. */
const BAR_CAP = 150;
const RIBBON_H = RIBBON_PICTURE_H;
const SHELF_H = TUG_SHELF_H;
/** The gold ring picture is this many times the face button size; its hollow is 72% of its width. */
const RING_PER_FACE = 1.22;
const RING_HOLLOW = 0.72;
const BUTTON_DISC = 1.04; // disc picture across, as a share of SWORD_ART
/** Stars for a won fight. Starter - James to approve. */
const STARS_PER_WIN = 1;

// Feel: timings (milliseconds) and sizes (world units). These are not balance numbers.
const HOP_ARC = 70; // how high the hop rises above the straight line
const LAND_SQUASH_X = 1.25; // squash on landing
const LAND_SQUASH_Y = 0.8;
const SWIRL_RADIUS = 0.45; // swirl start distance from the center, in cells
const SWIRL_BLOB = 0.12; // blob size, in cells
const SWIRL_TURNS = 1.25;
const HATCH_START_SCALE = 0.4;
const EGG_DROP_HEIGHT = 0.9; // how far above the cell an egg starts, in cells
const EGG_SHELL = 0xfff9c4;
const EGG_SHELL_EDGE = 0xffb300;
const LUCKY_SHELL = 0xffd600;
const LUCKY_SHELL_EDGE = 0xff8f00;
const SPARKLE_COUNT = 10;
const SPARKLE_MS = 450;
const BUTTON_BOB = 8; // ready bob height
const BUTTON_BOB_MS = 900;
const BUTTON_CALM_ALPHA = 0.6;
const BUTTON_STUCK_BOB = 26; // stronger bounce when the board is stuck
const BUTTON_STUCK_MS = 450;
const BUTTON_SQUASH_MS = 120;
const GLOW_PULSE_MS = 900; // one half of the soft glow pulse
const GLOW_ALPHA_LOW = 0.35;
const GLOW_ALPHA_HIGH = 0.7;
const GLOW_SCALE_LOW = 0.94;
const GLOW_SCALE_HIGH = 1.08;
const SHAKE_MS = 250;
const SHAKE_DISTANCE = 10;
const DRAG_THRESHOLD = 20; // finger must move this far to count as a drag
const DRAG_SCALE = 1.12;
/** Circle radius of every piece as a share of a cell; the picture itself grows with level (levelScale), so level 10 can spill a little past its cell. */
const PIECE_RADIUS = 0.46;
/** A giant's Mega badge: its size and how far from the cell's middle it sits (shares of a cell). */
const MEGA_BADGE_D = 0.34;
const MEGA_BADGE_AT = 0.31;
const SNAP_BACK_MS = 180;
const SELL_SHRINK_MS = 260; // a sold creature shrinks into the jar
const JAR_DROP_PAD = 30; // the jar accepts a drop a little outside its picture
const COIN_FLY_R = 24;
const COIN_SCATTER_MS = 150;
const COIN_FLY_MS = 480;
const COIN_STAGGER_MS = 60;
const MOVE_MS = 160;
const GIFT_CHECK_MS = 60_000; // how often a board left open looks for a new day
const GIFT_POP_MS = 90;
const GIFT_FLY_MS = 800; // a kept gift egg flying to the nest

interface PieceView {
  container: Phaser.GameObjects.Container;
  /** The moving picture of a secret monster; null for everything else. */
  sprite: MonsterSprite | null;
  /** A giant's badge and Mega looks; null for everything else. */
  mega: MegaArt | null;
  glow: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null;
  glowMode: 'pulse' | 'still' | 'none';
  key: string;
  /** An animation reached inside the picture, so it is made again instead of just being put back. */
  dirty?: boolean;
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

/** Tug-of-war colours: his side green, the enemy's red. */
const TUG_GREEN = 0x66bb6a;
const TUG_GREEN_DARK = 0x2e7d32;
const TUG_RED = 0xe53935;
const TUG_RED_DARK = 0xb71c1c;
const TUG_INK = 0x4e342e;
const TUG_SLIDE_MS = 300;
const TUG_POP_MS = 110;

/** A chunky little fist (about `size` across), drawn in code: a rounded palm, four knuckle bumps and a thumb. */
function makeFist(scene: Phaser.Scene, fill: number, edge: number, size: number): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  const k = size / 44;
  g.fillStyle(fill).lineStyle(Math.max(2, 3 * k), edge);
  g.fillRoundedRect(-16 * k, -8 * k, 32 * k, 28 * k, 8 * k);
  g.strokeRoundedRect(-16 * k, -8 * k, 32 * k, 28 * k, 8 * k);
  for (let i = 0; i < 4; i++) {
    g.fillCircle((-12 + i * 8) * k, -9 * k, 7.5 * k);
    g.strokeCircle((-12 + i * 8) * k, -9 * k, 7.5 * k);
  }
  g.fillRoundedRect(-17 * k, -10 * k, 34 * k, 10 * k, 5 * k); // cover the seams between the bumps
  g.fillEllipse(-18 * k, 10 * k, 12 * k, 18 * k);
  g.strokeEllipse(-18 * k, 10 * k, 12 * k, 18 * k);
  g.lineStyle(Math.max(2, 2 * k), edge, 0.8);
  for (let i = 0; i < 3; i++) g.lineBetween((-8 + i * 8) * k, -14 * k, (-8 + i * 8) * k, -2 * k);
  return scene.add.container(0, 0, [g]);
}

/** What the shop hands back to the board after a purchase: the hatch events and what was found before it. */
export interface ShopBuyData {
  events: BoardEvent[];
  foundBefore: string[];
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
  private rules!: FightRules;
  private board!: Board;
  private best: BestLevels = {};
  private found = new Set<string>();
  /** The loaded save; fields this scene does not change yet (fight level, stars) are written back as they were. */
  private saved: SaveData = defaultSave();
  private store: SaveStore | null = null;
  private rng: () => number = mulberry32(1);
  private slotLayer!: Phaser.GameObjects.Container;
  private pieceLayer!: Phaser.GameObjects.Container;
  private hitLayer!: Phaser.GameObjects.Container;
  private eggButton!: Phaser.GameObjects.Container;
  /** The painted egg inside the button. It bobs; the outer container takes the press squash and the taps. */
  private eggArt!: Phaser.GameObjects.Container;
  /** Scales the egg art to the cell size; the button itself keeps the press squash. */
  private eggScaler!: Phaser.GameObjects.Container;
  private eggState: 'ready' | 'calm' | 'stuck' | null = null;
  /** The golden ring behind the egg that pulses when the board is stuck. */
  private eggGlow!: Phaser.GameObjects.Ellipse;
  private layout!: GridLayout;
  private background!: Phaser.GameObjects.Rectangle;
  private paintedBg: Phaser.GameObjects.Image | null = null;
  /** Painted UI pieces; each is null when its picture is missing (the plain drawing shows instead). */
  private frame: Phaser.GameObjects.NineSlice | null = null;
  private ribbon: Phaser.GameObjects.NineSlice | null = null;
  private shelf: Phaser.GameObjects.NineSlice | null = null;
  private faceRing: Phaser.GameObjects.Image | null = null;
  private eggNest: Phaser.GameObjects.Image | null = null;
  private tugLayer!: Phaser.GameObjects.Container;
  private tugBar!: Phaser.GameObjects.Graphics;
  private tugSword!: Phaser.GameObjects.Container;
  private tugMineFist!: Phaser.GameObjects.Container;
  private tugEnemyFist!: Phaser.GameObjects.Container;
  private tugGiant: { kind: string; art: Phaser.GameObjects.Container } | null = null;
  private tugMineText!: Phaser.GameObjects.Text;
  private tugEnemyText!: Phaser.GameObjects.Text;
  private tugHit!: Phaser.GameObjects.Zone;
  private tugRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** The share the bar is drawing right now (it slides to the target) and the strength it last showed; null until first shown. */
  private tugShown: { v: number } | null = null;
  private tugMine: number | null = null;
  private tugTween: Phaser.Tweens.Tween | null = null;
  private starIcon!: Phaser.GameObjects.Container;
  private starText!: Phaser.GameObjects.Text;
  private coinIcon!: Phaser.GameObjects.Container;
  private coinText!: Phaser.GameObjects.Text;
  /** The coin number being shown; it climbs as flying coins land, and snaps to the saved total when animations are settled. */
  private coinShown = 0;
  /** Where flying coins land (the coin icon). */
  private coinTarget = { x: 0, y: 0 };
  private jarButton!: Phaser.GameObjects.Container;
  private jarArt!: Phaser.GameObjects.Container;
  private jarGlow!: Phaser.GameObjects.Ellipse;
  private jarRect = { x: 0, y: 0, w: 0, h: 0 };
  private jarWiggle: Phaser.Tweens.Tween | null = null;
  private faceButton!: Phaser.GameObjects.Container;
  private faceScaler!: Phaser.GameObjects.Container;
  private bookButton!: Phaser.GameObjects.Container;
  private bookScaler!: Phaser.GameObjects.Container;
  private mapButton!: Phaser.GameObjects.Container;
  private mapScaler!: Phaser.GameObjects.Container;
  private shopButton!: Phaser.GameObjects.Container;
  private shopScaler!: Phaser.GameObjects.Container;
  /** Set when the shop sent the player back with a purchase: it hatches into the board once the board is up. */
  private shopBuy: ShopBuyData | null = null;
  /** Set when the shop found the board full: the coin jar wiggles to hint at selling. */
  private jarHint = false;
  /** Set when the map sent the player here to fight: the fight starts as soon as the board is up. */
  private startFight = false;
  /** True once a button was tapped and the scene is on its way to another screen. */
  private leaving = false;
  private swordButton!: Phaser.GameObjects.Container;
  private swordArt!: Phaser.GameObjects.Container;
  private swordScaler!: Phaser.GameObjects.Container;
  private swordPulse: Phaser.Tweens.Tween | null = null;
  private gearButton!: Phaser.GameObjects.Container;
  /** The daily gift: visible only while today's is waiting. The scaler sizes the picture; the hopper inside the button hops. */
  private giftButton!: Phaser.GameObjects.Container;
  /** The Big Hatch's rainbow egg, in the gift's place when no gift is waiting. */
  private rainbowEgg!: Phaser.GameObjects.Container;
  private rainbowScaler!: Phaser.GameObjects.Container;
  /** His baby giants, sitting by the nest. */
  private buddies!: Phaser.GameObjects.Container;
  private giftScaler!: Phaser.GameObjects.Container;
  /** The opening gift and a kept egg on its way to the nest: over the buttons, under a reveal. */
  private giftFx!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  /** The reveal overlay: a scrim and the big new creatures, on top of everything. Empty when no reveal is showing. */
  private revealLayer!: Phaser.GameObjects.Container;
  /** Creatures this action found for the first time; shown once the board animation has landed. */
  private pendingReveal: FoundCreature[] = [];
  private views = new Map<number, PieceView>();
  /** The friends who ask, left of the board, and the card over everything when one is opened. */
  private friends!: FriendStrip;
  private cardLayer!: Phaser.GameObjects.Container;
  private cardSlot: number | null = null;
  private drag: DragState | null = null;
  /** True while a merge, hatch or snap-back animation is still running. */
  private busyNow = false;
  /** Busy also tells the update check: a waiting new version is only switched on while the board is idle. */
  private get busy(): boolean {
    return this.busyNow;
  }
  private set busy(value: boolean) {
    this.busyNow = value;
    setSafe(!value);
  }
  /** Bumped whenever running animations are thrown away, so their late callbacks do nothing. */
  private generation = 0;

  constructor() {
    super('Board');
  }

  init(data: { save?: SaveData; startFight?: boolean; shopBuy?: ShopBuyData; jarHint?: boolean }): void {
    this.saved = data?.save ?? defaultSave();
    this.startFight = data?.startFight === true;
    this.shopBuy = data?.shopBuy ?? null;
    this.jarHint = data?.jarHint === true;
  }

  preload(): void {
    preloadWorldArt(this, this.saved.world);
    preloadBabies(this, this.saved.buddies);
  }

  create(): void {
    // A world he is standing in that lost its progress to an old version gets it back, once.
    const restored = restoreLost(this.saved, this.registry.get('data') as GameData);
    if (restored !== this.saved) {
      this.saved = restored;
      (this.registry.get('saveStore') as SaveStore | undefined)?.save(restored);
    }
    this.data_ = worldView(this.registry.get('data') as GameData, this.saved.world);
    this.rules = afterLosses(luckyRules(rulesFromData(this.data_), this.saved, this.data_), this.saved.losses);
    this.store = (this.registry.get('saveStore') as SaveStore | undefined) ?? null;
    const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, this.saved.fightLevel);
    this.board = this.saved.board ? resizeBoard(this.saved.board, grid.cols, grid.rows) : createBoard(grid.cols, grid.rows);
    this.best = { ...this.saved.best };
    this.found = new Set(this.saved.found);
    this.views.clear();
    this.eggState = null;
    this.drag = null;
    this.busy = false;
    this.leaving = false;
    this.jarWiggle = null;
    // The seed is chosen here, in the render layer, so the sim itself never reads the clock.
    this.rng = mulberry32(Date.now() % 2147483647);
    this.background = this.add.rectangle(0, 0, 10, 10, 0xfff3d6);
    this.paintedBg = makeBackground(this, backgroundFor(this.data_, 'board'), this.scale.width, WORLD_HEIGHT);
    this.ribbon = makeUiSlice(this, 'ribbon', 400, RIBBON_H, { x: BAR_CAP, y: 0 });
    this.shelf = makeUiSlice(this, 'shelf', 400, SHELF_H, { x: BAR_CAP, y: 0 });
    this.frame = makeUiSlice(this, 'frame', 600, 600, { x: FRAME_MARGIN, y: FRAME_MARGIN }, FRAME_SCALE);
    this.tugLayer = this.add.container(0, 0);
    this.tugBar = this.add.graphics();
    this.tugSword = makeSwordArt(this);
    this.tugMineFist = makeFist(this, TUG_GREEN, TUG_GREEN_DARK, TUG_FIST);
    this.tugEnemyFist = makeFist(this, TUG_RED, TUG_RED_DARK, TUG_FIST);
    const tugStyle = { fontFamily: 'Arial, sans-serif', fontSize: '34px', fontStyle: 'bold', color: '#fff3d6', stroke: '#4e342e', strokeThickness: 6 };
    this.tugMineText = this.add.text(0, 0, '', tugStyle).setOrigin(0, 0.5);
    this.tugEnemyText = this.add.text(0, 0, '', tugStyle).setOrigin(0, 0.5);
    this.tugHit = this.add.zone(0, 0, 10, 10);
    this.tugHit.on('pointerdown', () => this.onSword());
    this.tugLayer.add([this.tugBar, this.tugSword, this.tugMineFist, this.tugMineText, this.tugEnemyFist, this.tugEnemyText, this.tugHit]);
    this.tugShown = null;
    this.tugGiant = null;
    this.tugMine = null;
    this.tugTween = null;
    // A star's bounding box is centred 0.095 r below its circle centre's top point, so nudge it down to centre it on the row.
    this.starIcon = this.add.container(0, 0, [makeStar(this, RIBBON_ICON_R).setY(RIBBON_ICON_R * 0.095)]);
    this.starText = this.add.text(0, 0, '', RIBBON_NUM_STYLE).setOrigin(0, 0.5);
    this.coinIcon = this.add.container(0, 0, [makeCoin(this, RIBBON_ICON_R)]);
    this.coinText = this.add.text(0, 0, '', RIBBON_NUM_STYLE).setOrigin(0, 0.5);
    this.coinShown = this.saved.coins;
    this.slotLayer = this.add.container(0, 0);
    this.makeJar();
    this.friends = new FriendStrip(this, (slot) => this.onFriend(slot));
    this.cardLayer = this.add.container(0, 0).setDepth(1100);
    this.cardSlot = null;
    this.pieceLayer = this.add.container(0, 0);
    this.fxLayer = this.add.container(0, 0);
    this.hitLayer = this.add.container(0, 0);
    this.revealLayer = this.add.container(0, 0).setDepth(1000);
    this.pendingReveal = [];
    this.eggNest = makeUiImage(this, 'nest', 384, 372);
    if (this.eggNest) {
      // The nest sits behind the egg button but is tappable too, so a tap on the straw presses the egg.
      this.eggNest.setInteractive({ useHandCursor: true });
      this.eggNest.on('pointerdown', () => this.onEgg());
    }
    this.makeEggButton();
    this.makeSwordButton();
    this.makeFaceButton();
    this.makeBookButton();
    this.makeMapButton();
    this.makeShopButton();
    this.makeGearButton();
    this.makeGift();
    this.placeFixtures();
    this.buildGrid();
    // Friends for a save that is ready for them, and new wishes for any that can no longer come true.
    if (this.tendFriends()) this.persist();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onCancel(p));
    this.input.on('gameout', () => this.onCancel(null));
    this.reconcile();
    this.startShopArrival();
    this.scale.on('resize', this.onResize, this);
    this.events.on('fight-done', this.onFightDone, this);
    // A board left open overnight: look for a new day when the page comes back, and now and then.
    const lookForGift = (): void => this.updateGift();
    document.addEventListener('visibilitychange', lookForGift);
    this.time.addEvent({ delay: GIFT_CHECK_MS, loop: true, callback: lookForGift });
    this.updateGift();
    this.swordPulse = null;
    if (this.startFight) {
      this.startFight = false;
      // Same path as tapping the sword; a beat later so the board is on screen first.
      this.time.delayedCall(250, () => this.onSword());
    }
    audioBus.enterScene('Board', this.data_.worlds[this.data_.world - 1]!.id);
    this.events.once('shutdown', () => {
      document.removeEventListener('visibilitychange', lookForGift);
      this.swordPulse = null;
      this.scale.off('resize', this.onResize, this);
      this.events.off('fight-done', this.onFightDone, this);
    });
  }

  /**
   * Secret monsters on the board breathe. The sword button pulses gently while there is at least one creature to send;
   * still when the board is empty.
   */
  update(_time: number, delta: number): void {
    for (const view of this.views.values()) {
      view.sprite?.update(delta);
      view.mega?.update(delta);
    }
    if (!this.swordButton) return;
    const has = this.board.cells.some((c) => c !== null);
    if (has && !this.swordPulse) {
      this.swordPulse = idle(this.tweens.add({ targets: this.swordButton, scale: 1.08, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
    } else if (!has && this.swordPulse) {
      this.swordPulse.remove();
      this.swordPulse = null;
      this.swordButton.setScale(1);
    }
  }

  /** Background, title, version tag and egg button for the current world width. */
  private placeFixtures(): void {
    const w = this.scale.width;
    const l = boardLayout(w, this.board.cols, this.board.rows);
    this.background.setPosition(w / 2, WORLD_HEIGHT / 2).setSize(w, WORLD_HEIGHT);
    this.friends.place(l.friends);
    if (this.paintedBg) fitBackground(this.paintedBg, w, WORLD_HEIGHT);
    this.starIcon.setPosition(l.starX, l.starY);
    if (this.ribbon) {
      const right = RIBBON_RIGHT;
      this.ribbon.setPosition(right / 2, RIBBON_Y);
      sizeUiSlice(this.ribbon, right, RIBBON_H, 1);
    }
    if (this.shelf) {
      this.shelf.setPosition(l.tug.shelf.x, l.tug.shelf.y);
      sizeUiSlice(this.shelf, l.tug.shelf.w, SHELF_H, 1);
    }
    this.faceButton.setPosition(l.face.x, l.face.y);
    if (this.faceRing) {
      const d = l.face.w * RING_PER_FACE;
      this.faceRing.setDisplaySize(d, d);
      this.faceScaler.setScale((d * RING_HOLLOW) / FACE_ART);
    } else {
      this.faceScaler.setScale(l.face.w / FACE_ART);
    }
    this.faceButton.removeInteractive();
    this.faceButton.setSize(l.face.w, l.face.h);
    this.faceButton.setInteractive({ useHandCursor: true });
    this.bookButton.setPosition(l.book.x, l.book.y);
    this.bookScaler.setScale(l.book.w / BOOK_ART);
    this.bookButton.removeInteractive();
    this.bookButton.setSize(l.book.w, l.book.h);
    this.bookButton.setInteractive({ useHandCursor: true });
    this.mapButton.setPosition(l.map.x, l.map.y);
    this.mapScaler.setScale(l.map.w / MAP_ART);
    this.mapButton.removeInteractive();
    this.mapButton.setSize(l.map.w, l.map.h);
    this.mapButton.setInteractive({ useHandCursor: true });
    this.shopButton.setPosition(l.shop.x, l.shop.y);
    this.shopScaler.setScale(l.shop.w / SHOP_ART);
    this.shopButton.removeInteractive();
    this.shopButton.setSize(l.shop.w, l.shop.h);
    this.shopButton.setInteractive({ useHandCursor: true });
    this.starText.setPosition(l.starX + STAR_TEXT_DX, l.starY).setText(String(this.saved.stars));
    this.coinIcon.setPosition(l.coinX, l.coinY);
    this.coinText.setPosition(l.coinX + COIN_TEXT_DX, l.coinY).setText(String(this.coinShown));
    this.coinTarget = { x: l.coinX, y: l.coinY };
    this.jarRect = { ...l.jar };
    this.jarButton.setPosition(l.jar.x, l.jar.y);
    this.jarArt.setScale(Math.min(l.jar.w / JAR_ART_W, l.jar.h / JAR_ART_H));
    this.swordButton.setPosition(l.sword.x, l.sword.y);
    this.swordScaler.setScale(Math.min(l.sword.w, l.sword.h) / SWORD_ART);
    if (this.eggNest) this.eggNest.setPosition(l.nest.x, l.nest.y).setDisplaySize(l.nest.w, l.nest.h);
    this.swordButton.removeInteractive();
    this.swordButton.setSize(l.sword.w, l.sword.h);
    this.swordButton.setInteractive({ useHandCursor: true });
    this.placeTug(l.tug);
    this.gearButton.setPosition(l.gear.x, l.gear.y);
    this.gearButton.removeInteractive();
    this.gearButton.setSize(l.gear.w, l.gear.h);
    this.gearButton.setInteractive({ useHandCursor: true });
    this.giftButton.setPosition(l.gift.x, l.gift.y);
    this.giftScaler.setScale(l.gift.h / GIFT_ART_H);
    this.giftButton.removeInteractive();
    this.giftButton.setSize(l.gift.w, l.gift.h);
    this.giftButton.setInteractive({ useHandCursor: true });
    this.rainbowEgg.setPosition(l.gift.x, l.gift.y);
    this.rainbowScaler.setScale(l.gift.h / RAINBOW_H);
    this.rainbowEgg.removeInteractive();
    this.rainbowEgg.setSize(l.gift.w, l.gift.h);
    this.rainbowEgg.setInteractive({ useHandCursor: true });
    (this.buddies.list as Phaser.GameObjects.Container[]).forEach((baby, i, all) => {
      const { x, y, h } = buddySpot(i, all.length, l.babies);
      baby.setPosition(x, y).setScale(h / BUDDY_H);
    });
    this.eggButton.setPosition(l.egg.x, l.egg.y);
    this.eggScaler.setScale(l.eggScale);
    this.eggButton.removeInteractive();
    this.eggButton.setSize(l.egg.w, l.egg.h);
    this.eggButton.setInteractive({ useHandCursor: true });
  }

  /** The screen shape changed (turned sideways, window resized): lay everything out again without losing the board. */
  private onResize(): void {
    this.settle(true);
    this.closeFriendCard();
    this.placeFixtures();
    this.buildGrid();
    this.reconcile();
  }

  /** Put every piece of the strength tug-of-war where the layout says, then draw it at the share it is showing now. */
  private placeTug(t: TugLayout): void {
    this.tugSword.setPosition(t.sword.x, t.sword.y).setScale(t.sword.w / SWORD_ART).setVisible(t.sword.w > 0);
    this.tugHit.setPosition(t.hit.x, t.hit.y).setSize(t.hit.w, t.hit.h);
    this.tugHit.removeInteractive();
    this.tugHit.setInteractive({ useHandCursor: true });
    this.updateTug();
  }

  /**
   * Show his total strength against the next enemy team's. Called whenever the board or the fight level changes. The
   * boundary slides to the new share, and his fist pops when his number goes up.
   */
  private updateTug(): void {
    const mine = teamStrength(this.board, this.rules);
    const team = this.nextEnemy();
    const theirs = team.enemies.reduce((sum, e) => sum + e.power, 0);
    this.showTugGiant(team);
    this.setTugText(this.tugMineText, shortNumber(mine));
    this.setTugText(this.tugEnemyText, shortNumber(theirs));
    // Lay the bar out between the measured ends of the two numbers (so short numbers give the bar more room).
    const t = tugLayout(this.scale.width, this.tugMineText.displayWidth, this.tugEnemyText.displayWidth, this.tugGiant ? TUG_GIANT : TUG_FIST);
    this.tugRect = t.bar;
    this.tugMineFist.setPosition(t.mineFist.x, t.mineFist.y);
    this.tugEnemyFist.setPosition(t.enemyFist.x, t.enemyFist.y);
    this.tugGiant?.art.setPosition(t.enemyFist.x, t.enemyFist.y);
    this.tugMineText.setPosition(t.mineText.x, t.mineText.y);
    this.tugEnemyText.setPosition(t.enemyText.x, t.enemyText.y);
    const target = tugShare(mine, theirs);
    if (!this.tugShown) {
      this.tugShown = { v: target };
    } else if (this.tugShown.v !== target) {
      this.tugTween?.remove();
      // The bar and the fist are not part of the board, so a settle lets them finish.
      this.tugTween = idle(this.tweens.add({ targets: this.tugShown, v: target, duration: TUG_SLIDE_MS, ease: 'Sine.InOut', onUpdate: () => this.drawTug(), onComplete: () => (this.tugTween = null) }));
    }
    if (this.tugMine !== null && mine > this.tugMine) {
      this.tweens.killTweensOf(this.tugMineFist);
      this.tugMineFist.setScale(1);
      idle(this.tweens.add({ targets: this.tugMineFist, scale: 1.4, duration: TUG_POP_MS, yoyo: true, ease: 'Quad.Out', onComplete: () => this.tugMineFist.setScale(1) }));
    }
    this.tugMine = mine;
    this.drawTug();
  }

  /**
   * The next fight's enemy team. The one place the board asks, so the preview, the strength numbers, the fight itself and
   * its reward always agree on whether it is a giant boss.
   */
  private nextEnemy(): EnemyTeam {
    return enemyTeamFor(this.saved.fightLevel, this.rules, this.secretUnlocked());
  }

  /** When the next fight is a giant boss, his picture stands where the red fist is. */
  private showTugGiant(team: EnemyTeam): void {
    const giant = team.giant ? team.enemies[0]! : null;
    if (this.tugGiant?.kind !== giant?.kind) {
      this.tugGiant?.art.destroy();
      this.tugGiant = null;
      if (giant) {
        const art = makeCreatureArt(this, this.data_, giant.kind, giant.level, TUG_GIANT / 1.95, { plain: true });
        this.tugLayer.addAt(art, this.tugLayer.getIndex(this.tugHit));
        this.tugGiant = { kind: giant.kind, art };
      }
    }
    this.tugEnemyFist.setVisible(!giant);
  }

  /** Cream numbers, shrunk if needed so even "120M" stays inside its reserved width. */
  private setTugText(text: Phaser.GameObjects.Text, value: string): void {
    text.setText(value).setScale(1);
    if (text.width > TUG_TEXT_W) text.setScale(TUG_TEXT_W / text.width);
  }

  /** The chunky tug bar: red all the way, green from the left up to the boundary, a knot at the boundary. */
  private drawTug(): void {
    const g = this.tugBar;
    const r = this.tugRect;
    const share = this.tugShown?.v ?? 0.5;
    const left = r.x - r.w / 2;
    const top = r.y - r.h / 2;
    const radius = r.h / 2;
    const edge = left + r.w * share;
    g.clear();
    g.fillStyle(TUG_RED).fillRoundedRect(left, top, r.w, r.h, radius);
    g.fillStyle(TUG_GREEN).fillRoundedRect(left, top, Math.max(radius * 2, edge - left), r.h, radius);
    // The green must not spill past the red when the boundary is near an end: redraw the red end over it.
    g.fillStyle(TUG_RED).fillRoundedRect(edge, top, Math.max(0, left + r.w - edge), r.h, { tl: 0, bl: 0, tr: radius, br: radius });
    g.fillStyle(0xffffff, 0.28).fillRoundedRect(left + 8, top + 6, r.w - 16, r.h * 0.22, r.h * 0.11);
    g.lineStyle(6, TUG_INK).strokeRoundedRect(left, top, r.w, r.h, radius);
    g.fillStyle(0xfff3d6).fillCircle(edge, r.y, r.h * 0.46);
    g.lineStyle(5, TUG_INK).strokeCircle(edge, r.y, r.h * 0.46);
    g.fillStyle(0x8d6e63).fillCircle(edge, r.y, r.h * 0.2);
  }

  /** The current player's face, top-left. Tapping it goes back to the title screen (to switch player or add one). */
  private makeFaceButton(): void {
    const player = this.store?.currentPlayer() ?? null;
    const art = player ? makeFaceArt(this, this.data_, player.face, parseInt(player.color.slice(1), 16)) : this.add.container(0, 0);
    this.faceScaler = this.add.container(0, 0, [art]);
    this.faceRing = makeUiImage(this, 'ring', 384, 383);
    this.faceButton = this.add.container(0, 0, this.faceRing ? [this.faceRing, this.faceScaler] : [this.faceScaler]);
    this.faceButton.setSize(FACE_ART, FACE_ART);
    this.faceButton.setInteractive({ useHandCursor: true });
    this.faceButton.on('pointerdown', () => {
      audioBus.play('button');
      this.onFace();
    });
  }

  /** Face tap: settle the pictures, write the save, then show the title screen (which holds every player's face and the "+"). */
  private onFace(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    this.persist();
    this.tweens.add({ targets: this.faceButton, scale: 1.1, duration: 80, yoyo: true });
    // Not awaited: picking a player waits for any write still going.
    void this.store?.flush();
    this.scene.start('Title');
  }

  /** The settings gear (a wooden disc with a gear), bottom-right corner. */
  private makeGearButton(): void {
    const r = 110;
    const g = this.add.graphics();
    drawGear(g, r * 0.34);
    this.gearButton = this.add.container(0, 0, [makeDisc(this, r), g]);
    this.gearButton.setSize(r, r);
    this.gearButton.setInteractive({ useHandCursor: true });
    this.gearButton.on('pointerdown', () => {
      audioBus.play('button');
      this.onGear();
    });
  }

  /** Gear tap: settle the pictures, write the save, then open settings (its X comes back here with the same save). */
  private onGear(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    this.persist();
    this.tweens.add({ targets: this.gearButton, scale: 1.1, duration: 80, yoyo: true });
    void this.store?.flush();
    const save: SaveData = { ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board };
    this.scene.start('Settings', { from: 'Board', save });
  }

  /** The collection book button, top bar. */
  private makeBookButton(): void {
    this.bookScaler = this.add.container(0, 0, [makeBookArt(this)]);
    this.bookButton = this.add.container(0, 0, [this.bookScaler]);
    this.bookButton.setSize(BOOK_ART, BOOK_ART);
    this.bookButton.setInteractive({ useHandCursor: true });
    this.bookButton.on('pointerdown', () => {
      audioBus.play('button');
      this.onBook();
    });
  }

  /** Book tap: settle the pictures, write the save, then open the book with what this player has found. */
  private onBook(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    this.persist();
    this.tweens.add({ targets: this.bookButton, scale: 1.1, duration: 80, yoyo: true });
    void this.store?.flush();
    const save: SaveData = { ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board };
    this.scene.start('Book', { save });
  }

  /** The map button, top bar. */
  private makeMapButton(): void {
    this.mapScaler = this.add.container(0, 0, [makeMapArt(this)]);
    this.mapButton = this.add.container(0, 0, [this.mapScaler]);
    this.mapButton.setSize(MAP_ART, MAP_ART);
    this.mapButton.setInteractive({ useHandCursor: true });
    this.mapButton.on('pointerdown', () => {
      audioBus.play('button');
      this.onMap();
    });
  }

  /** Map tap: settle the pictures, write the save, then open the level map with this player's progress. */
  private onMap(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    this.persist();
    this.tweens.add({ targets: this.mapButton, scale: 1.1, duration: 80, yoyo: true });
    void this.store?.flush();
    const save: SaveData = { ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board };
    this.scene.start('Map', { save });
  }

  /** The shop button (a little market stall), just above the coin jar. */
  private makeShopButton(): void {
    this.shopScaler = this.add.container(0, 0, [makeShopArt(this)]);
    this.shopButton = this.add.container(0, 0, [this.shopScaler]);
    this.shopButton.setSize(SHOP_ART, SHOP_ART);
    this.shopButton.setInteractive({ useHandCursor: true });
    this.shopButton.on('pointerdown', () => {
      audioBus.play('button');
      this.onShop();
    });
  }

  /** Shop tap: settle the pictures, start writing the save, and open the shop at once with this player's coins and collection. */
  private onShop(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    this.persist();
    // Not awaited: the shop gets the same state in memory, so the child need not wait for the write.
    void this.store?.flush();
    const save: SaveData = { ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board };
    this.scene.start('Shop', { save });
  }

  /**
   * Back from the shop. A purchase is already in the save and the board; its creature is hidden for a moment and then
   * hatches from an egg like any other (with the first-time reveal when it is new). A full board wiggles the coin jar.
   */
  private startShopArrival(): void {
    const buy = this.shopBuy;
    this.shopBuy = null;
    if (buy && buy.events.length > 0) {
      const steps = planAnimation(buy.events, null);
      for (const step of steps) if (step.type === 'hatch') this.destroyView(step.index);
      this.pendingReveal = newlyFound(buy.events, new Set(buy.foundBefore));
      this.busy = true;
      const gen = ++this.generation;
      this.time.delayedCall(350, () => {
        if (gen === this.generation) this.playHatches(steps, gen);
      });
    }
    if (this.jarHint) {
      this.jarHint = false;
      this.time.delayedCall(350, () => {
        if (this.drag === null) this.setJarActive(true);
      });
      this.time.delayedCall(2200, () => {
        if (this.drag === null) this.setJarActive(false);
      });
    }
  }

  /** The coin jar beside the board: a drop target. It wiggles and glows while a creature is being dragged. */
  private makeJar(): void {
    this.jarGlow = this.add.ellipse(0, 0, JAR_ART_W * 1.35, JAR_ART_H * 1.2, 0xffd600, 0.5).setStrokeStyle(10, 0xfff176).setVisible(false);
    // The glow lives inside the art container so it is scaled and wiggled with the jar.
    this.jarArt = makeJarArt(this);
    this.jarArt.addAt(this.jarGlow, 0);
    this.jarButton = this.add.container(0, 0, [this.jarArt]);
    this.jarWiggle = null;
  }

  /** Start or stop the "drop here" hint on the jar. */
  private setJarActive(on: boolean): void {
    if (this.jarWiggle) {
      this.jarWiggle.remove();
      this.jarWiggle = null;
    }
    this.tweens.killTweensOf(this.jarArt);
    this.tweens.killTweensOf(this.jarGlow);
    this.jarArt.setAngle(0);
    this.jarButton.setScale(1);
    this.jarGlow.setVisible(on).setAlpha(0.5).setScale(1);
    if (!on) return;
    this.jarWiggle = this.tweens.add({ targets: this.jarArt, angle: { from: -5, to: 5 }, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: this.jarGlow, alpha: 0.2, scale: 1.08, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private overJar(x: number, y: number): boolean {
    const j = this.jarRect;
    return Math.abs(x - j.x) <= j.w / 2 + JAR_DROP_PAD && Math.abs(y - j.y) <= j.h / 2 + JAR_DROP_PAD;
  }

  // ---------------------------------------------------------------- friends

  /**
   * Count an action for the friends, bring in new ones and replace wishes that cannot come true, then show it. The save in
   * memory holds the result; the caller persists it. True when anything changed.
   */
  private tendFriends(action: Action = {}): boolean {
    const now: SaveData = { ...this.saved, best: this.best, found: [...this.found], board: this.board };
    const { save, fresh } = updateFriends(now, this.rng, this.rules, action);
    const changed = save !== now;
    if (changed) this.saved = save;
    this.showFriends(fresh);
    return changed;
  }

  private showFriends(enter: readonly number[] = []): void {
    this.friends.sync({ requests: this.saved.requests, rules: this.rules, giants: this.secretUnlocked() }, enter);
  }

  /** A tap on a friend: collect what he owes, or open his card. */
  private onFriend(slot: number): void {
    const r = this.saved.requests[slot];
    if (!r || this.drag || this.leaving || this.cardSlot !== null || !this.friends.isHere(slot)) return;
    this.settle();
    if (isDone(r)) {
      this.collect(slot);
      return;
    }
    audioBus.play('page');
    this.openFriendCard(slot, true);
  }

  /** The reward and the friend's next wish go into one save first; the flying coins and eggs are only the show. */
  private collect(slot: number): void {
    const out = collectFriend({ ...this.saved, best: this.best, found: [...this.found], board: this.board }, slot, this.rng, this.rules);
    if (!out) return;
    this.saved = out.save;
    this.persist();
    void this.store?.flush();
    const at = this.friends.bubbleAt(slot);
    audioBus.play(out.reward.luckyEggs > 1 ? 'champion' : 'lucky');
    this.sparkleBurst(at.x, at.y, 180, this.giftFx);
    this.flyCoins(at.x, at.y, out.reward.coins);
    for (let i = 0; i < out.reward.luckyEggs; i++) this.flyEggToNest(at, 90, 200 + i * 220);
    this.showFriends([slot]);
  }

  private openFriendCard(slot: number, pop: boolean): void {
    const r = this.saved.requests[slot];
    this.closeFriendCard();
    if (!r) return;
    this.cardSlot = slot;
    buildFriendCard(this, this.cardLayer, {
      request: r,
      slot,
      wish: wishPicture(r, this.rules, this.secretUnlocked()),
      recipe: wishRecipe(r, this.best, this.rules),
      reward: friendReward(this.saved, slot, this.rules),
      pop,
      onClose: () => {
        if (this.cardSlot === null) return;
        audioBus.play('button');
        this.closeFriendCard();
      },
      onSwap: () => this.swapWish(slot),
    });
  }

  private swapWish(slot: number): void {
    if (this.cardSlot !== slot) return;
    const next = swapFriend({ ...this.saved, best: this.best, found: [...this.found], board: this.board }, slot, this.rng, this.rules);
    if (!next) return;
    this.saved = next;
    this.persist();
    audioBus.play('page');
    this.showFriends([slot]);
    this.openFriendCard(slot, true);
  }

  private closeFriendCard(): void {
    this.cardSlot = null;
    for (const child of this.cardLayer.list) this.tweens.killTweensOf(child);
    this.cardLayer.removeAll(true);
  }

  // ---------------------------------------------------------------- daily gift

  /** The wrapped egg, GIFT_ART_H tall around (0, 0); drawn in code when there is no art. */
  private makeGiftPicture(): Phaser.GameObjects.GameObject {
    const image = makeUiImage(this, 'gift', GIFT_ART_W, GIFT_ART_H);
    if (image) return image;
    const g = this.add.graphics();
    g.fillStyle(0xffd600).fillEllipse(0, 20, 220, 300);
    g.lineStyle(10, 0xff8f00).strokeEllipse(0, 20, 220, 300);
    g.fillStyle(0xe53935).fillRect(-20, -130, 40, 300).fillRect(-108, 10, 216, 40);
    g.fillEllipse(-48, -140, 90, 54).fillEllipse(48, -140, 90, 54);
    g.fillStyle(0xb71c1c).fillCircle(0, -130, 26);
    return g;
  }

  private makeGift(): void {
    this.giftScaler = this.add.container(0, 0, [this.makeGiftPicture()]);
    const hopper = this.add.container(0, 0, [this.giftScaler]);
    this.giftButton = this.add.container(0, 0, [hopper]).setVisible(false);
    this.giftButton.on('pointerdown', () => this.onGift());
    animate(this, hopper, (ms) => hopper.setY(giftHop(ms)));
    this.giftFx = this.add.container(0, 0).setDepth(900);
    this.rainbowScaler = this.add.container(0, 0, [makeRainbowEgg(this)]);
    const eggHopper = this.add.container(0, 0, [this.rainbowScaler]);
    this.rainbowEgg = this.add.container(0, 0, [eggHopper]).setVisible(false);
    this.rainbowEgg.on('pointerdown', () => this.onRainbowEgg());
    animate(this, eggHopper, (ms) => eggHopper.setY(giftHop(ms)));
    this.buddies = this.add.container(0, 0, // The corner by the nest holds ten: the newest. All of them still help.
      this.saved.buddies.slice(-10).map((kind) => makeBuddy(this, this.data_.full, kind, BUDDY_H)));
  }

  /** The rainbow egg opens its own page; nothing changes in the game until he holds the egg there. */
  private onRainbowEgg(): void {
    if (this.drag || this.leaving) return;
    this.leaving = true;
    this.settle();
    audioBus.play('button');
    this.persist();
    void this.store?.flush();
    this.scene.start('Hatch', { save: { ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board } });
  }

  /** Shown when today's gift is waiting, otherwise nothing at all. */
  private updateGift(): void {
    const gift = giftReady(this.saved.lastGift, today());
    this.giftButton.setVisible(gift);
    this.rainbowEgg.setVisible(!gift && eggReady({ ...this.saved, found: [...this.found] }, this.data_));
  }

  /** Gift tap: one lucky egg, hatched at once, or kept for the next egg press when the board is full. */
  private onGift(): void {
    if (this.drag || this.leaving) return;
    this.settle();
    const claim = claimGift(this.saved, this.board, today(), this.rng, this.rules);
    if (!claim) {
      this.updateGift();
      return;
    }
    // The day and the egg go out in the same save (apply persists), so a closed app neither loses nor doubles it.
    this.saved = claim.save;
    this.updateGift();
    audioBus.play('mix');
    this.popGift();
    if (claim.kept) {
      this.persist();
      this.flyGiftToNest();
    } else {
      this.apply(claim.board, claim.events, null);
    }
    void this.store?.flush();
  }

  /** The wrapping squashes, swells and is gone, with sparkles. */
  private popGift(): void {
    const { x, y } = this.giftButton;
    const scale = this.giftScaler.scaleY;
    const pic = this.add.container(x, y, [this.makeGiftPicture()]).setScale(scale);
    this.giftFx.add(pic);
    this.sparkleBurst(x, y, GIFT_ART_H * scale, this.giftFx);
    this.tweens.add({
      targets: pic,
      scaleX: scale * 1.18,
      scaleY: scale * 0.82,
      duration: GIFT_POP_MS,
      yoyo: true,
      onComplete: () => this.tweens.add({ targets: pic, scale: scale * 1.3, alpha: 0, duration: GIFT_POP_MS * 2, ease: 'Quad.Out', onComplete: () => pic.destroy() }),
    });
  }

  /** A full board: the lucky egg flies to the nest, to show that it was kept. */
  private flyGiftToNest(): void {
    this.flyEggToNest({ x: this.giftButton.x, y: this.giftButton.y }, this.giftButton.height * 0.8, GIFT_POP_MS * 2);
  }

  /** A lucky egg `size` high sails from `from` into the nest. */
  private flyEggToNest(from: { x: number; y: number }, size: number, delay: number): void {
    const to = { x: this.eggButton.x, y: this.eggButton.y };
    const egg = makePropImage(this, 'egg_lucky', size) ?? this.add.ellipse(0, 0, size * 0.66, size * 0.8, LUCKY_SHELL).setStrokeStyle(7, LUCKY_SHELL_EDGE);
    const flyer = this.add.container(from.x, from.y, [egg]);
    this.giftFx.add(flyer);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: GIFT_FLY_MS,
      delay,
      ease: 'Sine.InOut',
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        const t = tween.getValue() ?? 0;
        flyer.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - 4 * HOP_ARC * 2 * t * (1 - t)).setScale(1 - 0.35 * t);
      },
      onComplete: () => {
        flyer.destroy();
        audioBus.play('lucky');
        this.pressSquash();
        this.sparkleBurst(to.x, to.y, size, this.giftFx);
      },
    });
  }

  private makeSwordButton(): void {
    const badge = makeUiImage(this, 'button', SWORD_ART * BUTTON_DISC, SWORD_ART * BUTTON_DISC * (384 / 379)) ?? this.add.circle(0, 0, SWORD_ART * 0.46, 0xffe0b2, 0.8);
    this.swordArt = makeSwordArt(this);
    this.swordScaler = this.add.container(0, 0, [badge, this.swordArt]);
    this.swordButton = this.add.container(0, 0, [this.swordScaler]);
    this.swordButton.setSize(SWORD_ART, SWORD_ART);
    this.swordButton.setInteractive({ useHandCursor: true });
    this.swordButton.on('pointerdown', () => this.onSword());
  }

  /** Sword tap: fight the next enemy team with the creatures on the board. The board itself is never changed by a fight. */
  private onSword(): void {
    if (this.drag) return;
    audioBus.play('button');
    this.settle();
    this.tweens.killTweensOf(this.swordButton);
    this.swordPulse = null;
    this.swordButton.setAngle(0).setScale(1);
    const team: Piece[] = [];
    const teamCells: number[] = [];
    this.board.cells.forEach((c, i) => {
      if (c) {
        team.push(c);
        teamCells.push(i);
      }
    });
    if (team.length === 0) {
      this.tweens.add({ targets: this.swordButton, angle: { from: -8, to: 8 }, duration: 80, yoyo: true, repeat: 3, onComplete: () => this.swordButton.setAngle(0) });
      return;
    }
    const fight = simulateFight(this.board, this.saved.fightLevel, this.rng, this.rules, this.secretUnlocked(), fightStomp(this.saved, this.data_));
    const payload: FightSceneData = {
      team: team.map((p) => ({ ...p })),
      cells: teamCells,
      cols: this.board.cols,
      rows: this.board.rows,
      enemy: this.nextEnemy(),
      fight,
      rules: this.rules,
      stars: this.saved.stars,
      world: this.data_.world,
    };
    this.scene.pause();
    this.scene.launch('Fight', payload);
  }

  /** The fight scene is gone and the board is running again: hand out the reward and save. */
  private onFightDone(result: 'win' | 'tooWeak'): void {
    this.settle();
    this.updateGift(); // midnight may have passed during the fight
    setSafe(!this.busy); // the fight scene marked it unsafe
    const beaten = this.nextEnemy();
    const pay = fightCoins(result, this.saved.fightLevel, beaten.boss, this.rules, beaten.giant);
    const earned = pay + (result === 'win' ? extraCoins(this.saved, this.data_, pay) + bossCoins(this.saved, this.data_, beaten.boss, pay) : 0);
    const swordAt = { x: this.swordButton.x, y: this.swordButton.y };
    this.saved = { ...this.saved, coins: this.saved.coins + earned };
    if (result === 'win') {
      const fought = this.saved.fightLevel;
      this.saved = { ...this.saved, stars: this.saved.stars + STARS_PER_WIN, fightLevel: fought + 1, losses: 0, luckyEggs: this.saved.luckyEggs + bossEggs(this.saved, beaten.boss) + levelEggs(this.saved, this.data_, fought) };
      this.updateGift(); // this win may bring the rainbow egg
      this.rules = afterLosses(this.rules, 0);
      this.tendFriends({ win: { fightLevel: fought, boss: beaten.boss } });
      const grid = gridForFightLevel(this.data_.board.start, this.data_.board.growth, this.saved.fightLevel);
      if (grid.cols !== this.board.cols || grid.rows !== this.board.rows) {
        this.growTo(grid.cols, grid.rows);
      } else {
        this.placeFixtures();
        this.persist();
      }
      this.flyCoins(swordAt.x, swordAt.y, earned);
      return;
    }
    // The same team is a little weaker next time, so he is never stuck; the tug-of-war shows it.
    this.saved = { ...this.saved, losses: this.saved.losses + 1 };
    this.rules = afterLosses(this.rules, this.saved.losses);
    this.updateTug();
    // Too weak: exactly one free lucky egg. A full board keeps it for the next egg press.
    const gift = giftLuckyEgg(this.board, this.rng, this.best, this.rules);
    if (gift.events.length === 0) {
      this.saved = { ...this.saved, luckyEggs: this.saved.luckyEggs + 1 };
      this.persist();
      this.flyCoins(swordAt.x, swordAt.y, earned);
      return;
    }
    this.apply(gift.board, gift.events, null);
    this.flyCoins(swordAt.x, swordAt.y, earned);
  }

  /**
   * Coins pop out of (x, y), scatter a little, then fly into the coin counter, which climbs as they land. `earned` is
   * already in the save; the counter first shows the old total. Decorative: a settle removes the coins and snaps the
   * number to the saved total. `onDone` runs when the last coin has landed.
   */
  private flyCoins(x: number, y: number, earned: number, onDone?: () => void): void {
    if (earned <= 0) {
      onDone?.();
      return;
    }
    const n = Math.min(10, 3 + Math.floor(Math.log10(Math.max(1, earned)) * 2));
    const base = this.saved.coins - earned;
    this.coinShown = base;
    this.coinText.setText(String(base));
    for (let i = 0; i < n; i++) {
      const coin = makeCoin(this, COIN_FLY_R).setPosition(x, y).setScale(0.3);
      this.fxLayer.add(coin);
      const a = (i / n) * Math.PI * 2 + 0.4;
      const reach = 70 + (i % 3) * 25;
      const last = i === n - 1;
      this.tweens.add({
        targets: coin,
        x: x + Math.cos(a) * reach,
        y: y + Math.sin(a) * reach * 0.8 - 30,
        scale: 1,
        duration: COIN_SCATTER_MS,
        ease: 'Back.Out',
        onComplete: () => {
          this.tweens.add({
            targets: coin,
            x: this.coinTarget.x,
            y: this.coinTarget.y,
            scale: 0.6,
            duration: COIN_FLY_MS,
            delay: i * COIN_STAGGER_MS,
            ease: 'Quad.In',
            onComplete: () => {
              coin.destroy();
              this.coinShown = last ? this.saved.coins : Math.min(this.saved.coins, base + Math.round((earned * (i + 1)) / n));
              this.coinText.setText(String(this.coinShown));
              this.tweens.killTweensOf(this.coinIcon);
              this.coinIcon.setScale(1);
              this.tweens.add({ targets: this.coinIcon, scale: 1.35, duration: 90, yoyo: true });
              if (last) onDone?.();
            },
          });
        },
      });
    }
  }

  /** Sell the creature in `from`: the sim empties the cell now, the picture shrinks into the jar, coins fly to the counter. */
  private sellPiece(from: number): void {
    const result = sell(this.board, from, this.rules);
    const ev = result.events[0];
    if (!ev || ev.type !== 'sell') {
      this.snapBack(from);
      return;
    }
    this.board = result.board;
    this.updateTug();
    const coins = sellCoins(this.saved, this.data_, ev.coins);
    this.saved = { ...this.saved, coins: this.saved.coins + coins };
    this.updateEggButton();
    this.tendFriends(); // a sold giant can no longer be fed
    this.persist();
    this.busy = true;
    const gen = ++this.generation;
    const view = this.views.get(from);
    const jar = this.jarRect;
    const land = (): void => {
      if (gen !== this.generation) return;
      this.destroyView(from);
      audioBus.play('sell');
      this.tweens.add({ targets: this.jarButton, scaleX: 1.15, scaleY: 0.9, duration: 90, yoyo: true });
      this.flyCoins(jar.x, jar.y - jar.h * 0.2, coins, () => this.gate(gen));
    };
    if (!view) {
      land();
      return;
    }
    view.container.setDepth(1000);
    this.tweens.add({ targets: view.container, x: jar.x, y: jar.y - jar.h * 0.15, scale: 0.15, alpha: 0.6, duration: SELL_SHRINK_MS, ease: 'Quad.In', onComplete: land });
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
    this.eggGlow = this.add.ellipse(0, 0, EGG_R * 1.9, EGG_R * 2.3, 0xffd600, 0.5).setStrokeStyle(10, 0xfff176).setVisible(false);
    const eggPic = makePropImage(this, 'egg', EGG_R * 2.2);
    const shapes: Phaser.GameObjects.GameObject[] = eggPic
      ? [eggPic]
      : [
          this.add.ellipse(0, 0, EGG_R * 1.6, EGG_R * 2, 0xfff9c4).setStrokeStyle(10, 0xffb300),
          this.add.circle(-30, -40, 22, 0xffcc80),
          this.add.circle(34, 10, 28, 0xa5d6a7),
          this.add.circle(-20, 55, 20, 0x90caf9),
        ];
    this.eggArt = this.add.container(0, 0, shapes);
    this.eggScaler = this.add.container(0, 0, [this.eggGlow, this.eggArt]);
    this.eggButton = this.add.container(0, 0, [this.eggScaler]);
    this.eggButton.setSize(EGG_R * 1.6, EGG_R * 2);
    this.eggButton.setInteractive({ useHandCursor: true });
    this.eggButton.on('pointerdown', () => this.onEgg());
  }

  /** Ready (gentle bob and breathe) while any cell is empty; calm and dimmer when the board is full. */
  private updateEggButton(): void {
    const state = emptyCount(this.board) > 0 ? 'ready' : isStuck(this.board, this.rules) ? 'stuck' : 'calm';
    if (state === this.eggState) return;
    this.eggState = state;
    this.tweens.killTweensOf(this.eggArt);
    this.tweens.killTweensOf(this.eggGlow);
    this.eggArt.setPosition(0, 0).setScale(1);
    this.eggGlow.setVisible(false).setScale(1).setAlpha(1);
    if (state === 'stuck') {
      // Nothing can merge: the egg is the only move, so it shouts "press me" (golden pulse, bigger bounce, fully opaque).
      this.eggArt.setAlpha(1);
      this.eggGlow.setVisible(true);
      idle(this.tweens.add({ targets: this.eggGlow, scale: 1.08, alpha: 0.3, duration: BUTTON_STUCK_MS, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
      idle(this.tweens.add({ targets: this.eggArt, y: -BUTTON_STUCK_BOB, scaleX: 1.08, scaleY: 0.94, duration: BUTTON_STUCK_MS, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
      return;
    }
    if (state === 'calm') {
      this.eggArt.setAlpha(BUTTON_CALM_ALPHA);
      return;
    }
    this.eggArt.setAlpha(1);
    idle(this.tweens.add({ targets: this.eggArt, y: -BUTTON_BOB, scaleX: 1.03, scaleY: 0.98, duration: BUTTON_BOB_MS, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
  }

  /** A quick squash when the button is pressed. */
  private pressSquash(): void {
    this.tweens.killTweensOf(this.eggButton);
    this.eggButton.setScale(1).setAngle(0);
    this.tweens.add({ targets: this.eggButton, scaleX: 1.12, scaleY: 0.86, duration: BUTTON_SQUASH_MS / 2, yoyo: true, ease: 'Sine.Out', onComplete: () => this.eggButton.setScale(1) });
  }

  // ---------------------------------------------------------------- grid and pictures

  /** Slots and tap targets for the current board size. One target per cell, always the full cell (at least 110). */
  private buildGrid(): void {
    this.slotLayer.removeAll(true);
    this.hitLayer.removeAll(true);
    const { cols, rows, cells } = this.board;
    this.layout = boardLayout(this.scale.width, cols, rows).grid;
    const size = this.layout.cell;
    if (this.frame) {
      const gw = size * cols;
      const gh = size * rows;
      this.frame.setPosition(this.layout.left + gw / 2, this.layout.top + gh / 2);
      sizeUiSlice(this.frame, gw + 2 * FRAME_PAD, gh + 2 * FRAME_PAD, FRAME_SCALE);
    }
    const tileName = uiFor(this.data_, 'tile');
    if (uiTexture(tileName, this)) {
      // A dark backing shows between the rounded tiles.
      const gw = size * cols;
      const gh = size * rows;
      this.slotLayer.add(this.add.rectangle(this.layout.left + gw / 2, this.layout.top + gh / 2, gw + 8, gh + 8, backingColor(this.data_)));
    }
    for (let i = 0; i < cells.length; i++) {
      const { x, y } = cellCenter(this.layout, i);
      const tile = makeUiImage(this, tileName, size - 6, size - 6);
      if (tile) this.slotLayer.add(tile.setPosition(x, y));
      else this.slotLayer.add(this.add.rectangle(x, y, size - 12, size - 12, 0xffe0b2).setStrokeStyle(4, 0xffcc80));
      // A zone takes the taps without being drawn.
      const hit = this.add.zone(x, y, size, size).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(i, p));
      this.hitLayer.add(hit);
    }
  }

  private makeView(index: number, piece: Piece): PieceView {
    const size = this.layout.cell;
    const { x, y } = cellCenter(this.layout, index);
    const radius = size * PIECE_RADIUS;
    const giant = isSecret(piece.kind, this.rules);
    const sprite = giant ? this.makeMonster(piece.kind, megaOf(piece)) : null;
    const art = sprite?.image ?? makeCreatureArt(this, this.data_, piece.kind, piece.level, radius, { lucky: piece.lucky, champion: piece.champion === true, labelPx: Math.round(size * 0.3) });
    const container = this.add.container(x, y, [art]);
    container.setDepth(piece.level);
    this.pieceLayer.add(container);
    const mega = giant ? this.makeMegaArt(piece, container, sprite, art) : null;
    const view: PieceView = { container, sprite, mega, glow: null, glowMode: 'none', key: viewKey(piece, size) };
    this.views.set(index, view);
    return view;
  }

  /**
   * A secret monster's idle sprite, standing near the bottom of a cell (positions are relative to the cell center). Null
   * for other creatures, or when the art is off or the sheet is missing (the still picture shows instead). It takes no
   * input: taps and drags go to the cells.
   */
  private makeMonster(kind: string, mega: number): MonsterSprite | null {
    const def = ART_ENABLED ? monsterDef(kind) : null;
    if (!def || !this.textures.exists(def.key)) return null;
    const fit = megaFit(this.layout.cell, def.anchors.bodyHeight, def.anchors.bodyWidth, kind === this.data_.secret.finale.id, mega, this.data_.secret.mega.max);
    return new MonsterSprite(this, 0, fit.feetY, fit.scale, def);
  }

  /** A giant's badge and Mega looks, put around his picture in `container`. */
  private makeMegaArt(piece: Piece, container: Phaser.GameObjects.Container, sprite: MonsterSprite | null, art: Phaser.GameObjects.GameObject): MegaArt {
    const cell = this.layout.cell;
    const mega = megaOf(piece);
    const k = megaScale(mega, this.data_.secret.mega.max);
    let still;
    if (!sprite) {
      const radius = cell * PIECE_RADIUS;
      growStill(art as Phaser.GameObjects.Container, stillBox(this, piece.kind, piece.level, radius, 1), k);
      still = stillBox(this, piece.kind, piece.level, radius, k);
    }
    const out = new MegaArt(this, {
      kind: piece.kind,
      mega,
      color: colorForKind(this.data_, piece.kind),
      sprite,
      still,
      badge: { layer: this.pieceLayer, target: container, value: megaBadge(piece.level, mega), d: cell * MEGA_BADGE_D, dx: cell * MEGA_BADGE_AT, dy: cell * MEGA_BADGE_AT },
    });
    container.addAt(out.back, 0);
    container.add(out.front);
    return out;
  }

  private destroyView(index: number): void {
    const view = this.views.get(index);
    if (!view) return;
    this.tweens.killTweensOf(view.container);
    view.mega?.destroy();
    view.sprite?.destroy();
    view.container.destroy();
    this.views.delete(index);
  }

  /** Parent element colors of a hybrid kind, or null for a plain element. Reads data only. */
  private parentColors(kind: string): [number, number] | null {
    const parents = hybridParents(this.data_.mixes.mixes, kind);
    return parents ? [this.colorFor(parents[0]), this.colorFor(parents[1])] : null;
  }

  /**
   * The soft glow behind a piece. `pulse` is a tappable piece, `still` is a quiet two-tone outline for a hybrid that
   * cannot be tapped right now, `none` is nothing. Hybrids glow with both parent colors, others white.
   */
  private setGlow(view: PieceView, mode: 'pulse' | 'still' | 'none', radius: number, index: number, colors: [number, number] | null): void {
    if (view.glowMode === mode && (mode === 'none' || view.glow)) return;
    if (view.glow) {
      view.glow.destroy();
      view.glow = null;
    }
    view.glowMode = mode;
    if (mode === 'none') return;
    const r = radius + 12;
    // On the painted grass tiles a solid pale disc looks washed out: elements get only a ring, hybrids a fainter two-tone disc.
    const painted = uiTexture(uiFor(this.data_, 'tile'), this) !== null;
    const aLow = painted && colors ? 0.2 : GLOW_ALPHA_LOW;
    const aHigh = painted && colors ? 0.35 : GLOW_ALPHA_HIGH;
    const s = this.glowStamp(r, colors, painted);
    let glow: NonNullable<PieceView['glow']>;
    if (s) {
      glow = this.add.image(0, 0, s.key, s.frame);
    } else {
      glow = this.add.container(0, 0);
      if (colors) {
        glow.add(this.add.arc(0, 0, r, -90, 90, false, colors[0], 1));
        glow.add(this.add.arc(0, 0, r, 90, 270, false, colors[1], 1));
      } else if (painted) {
        glow.add(this.add.circle(0, 0, r - 4, 0xffffff, 0).setStrokeStyle(8, 0xffffff, 1));
      } else {
        glow.add(this.add.circle(0, 0, r, 0xffffff, 1));
      }
    }
    view.container.addAt(glow, 0);
    view.glow = glow;
    if (mode === 'still') {
      glow.setAlpha(aLow * 0.7);
      return;
    }
    // Neighbours start a little apart, so the board does not breathe all at once.
    const delay = (index * 90) % 450;
    animate(this, glow, (ms) => {
      const t = breathe(ms - delay, GLOW_PULSE_MS);
      glow.setAlpha(aLow + (aHigh - aLow) * t).setScale(GLOW_SCALE_LOW + (GLOW_SCALE_HIGH - GLOW_SCALE_LOW) * t);
    });
  }

  /** The glow's picture: both parent colours in halves, or a white ring on the grass, or a white disc without it. */
  private glowStamp(r: number, colors: [number, number] | null, painted: boolean): Stamp | null {
    const name = `glow:${r.toFixed(1)}:${colors ? colors.join('-') : painted ? 'ring' : 'disc'}`;
    return tryStamp(this, name, r * 2 + 2, r * 2 + 2, (ctx) => {
      const part = (radius: number, from: number, to: number, color: number): void => {
        ctx.beginPath();
        ctx.arc(0, 0, radius, from, to);
        ctx.fillStyle = css(color);
        ctx.fill();
      };
      if (colors) {
        part(r, -Math.PI / 2, Math.PI / 2, colors[0]);
        part(r, Math.PI / 2, Math.PI * 1.5, colors[1]);
      } else if (painted) {
        ctx.beginPath();
        ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
        ctx.lineWidth = 8;
        ctx.strokeStyle = css(0xffffff);
        ctx.stroke();
      } else {
        part(r, 0, Math.PI * 2, 0xffffff);
      }
    });
  }

  /**
   * Make the pictures match `this.board` exactly: right piece in every cell, resting at its cell center, no
   * leftovers. Pieces that already match are kept (so glows do not restart).
   */
  private reconcile(): void {
    const { cells } = this.board;
    for (const index of staleViews(cells, this.views, this.layout.cell)) this.destroyView(index);
    for (let i = 0; i < cells.length; i++) {
      const piece = cells[i];
      if (!piece) continue;
      const view = this.views.get(i) ?? this.makeView(i, piece);
      const { x, y } = cellCenter(this.layout, i);
      view.container.setPosition(x, y).setScale(1).setAngle(0).setAlpha(1).setDepth(piece.level);
      const colors = this.parentColors(piece.kind);
      const mode = canTap(this.board, i, this.rules) ? 'pulse' : colors ? 'still' : 'none';
      this.setGlow(view, mode, this.pieceRadius(piece) * (piece.champion ? levelScale(10) * 1.1 : levelScale(piece.level)), i, colors);
    }
    this.sortPieces();
    this.updateEggButton();
  }

  /** Higher levels over lower ones, and among equals the later cell on top, however long each picture has lived. */
  private sortPieces(): void {
    const cellOf = new Map<unknown, number>();
    for (const [index, view] of this.views) cellOf.set(view.container, index);
    this.pieceLayer.list.sort((a, b) => {
      const first = a as Phaser.GameObjects.Container;
      const second = b as Phaser.GameObjects.Container;
      return first.depth - second.depth || (cellOf.get(a) ?? 0) - (cellOf.get(b) ?? 0);
    });
  }

  private pieceRadius(piece: Piece): number {
    return this.layout.cell * PIECE_RADIUS;
  }

  /** Hand the current state to the save store (it writes a moment later, or at once when the page hides). */
  private persist(): void {
    this.store?.save({ ...this.saved, best: { ...this.best }, found: [...this.found], board: this.board });
  }

  /**
   * Throw away any running animation and show the true board. Called before every new action. Pictures that are already
   * right stay as they are, still glowing and breathing; `force` settles even when nothing is marked busy.
   */
  private settle(force = false): void {
    if (!force && !this.busy && this.drag === null) return;
    this.generation++;
    this.busy = false;
    this.drag = null;
    stopActionTweens(this.tweens);
    this.cameras.main.resetFX(); // a secret's footsteps shake the camera
    this.fxLayer.removeAll(true);
    this.giftFx.removeAll(true);
    this.pendingReveal = [];
    this.revealLayer.removeAll(true); // tweens are already killed, so nothing is left running on these
    this.starText.setText(String(this.saved.stars));
    this.starIcon.setScale(1);
    this.coinShown = this.saved.coins;
    this.coinText.setText(String(this.coinShown));
    this.coinIcon.setScale(1);
    this.setJarActive(false);
    this.eggButton.setAngle(0).setScale(1);
    this.buddies.setY(0); // a hop may have been cut short
    this.reconcile();
  }

  // ---------------------------------------------------------------- input

  private onEgg(): void {
    if (this.drag) return;
    this.settle();
    this.pressSquash();
    if (isStuck(this.board, this.rules)) {
      const rescued = rescueBoard(this.board, this.rules);
      this.apply(rescued.board, rescued.events, null);
      return;
    }
    if (emptyCount(this.board) === 0) {
      audioBus.play('nope');
      this.tweens.add({ targets: this.eggButton, angle: { from: -6, to: 6 }, duration: 70, yoyo: true, repeat: 2, onComplete: () => this.eggButton.setAngle(0) });
      return;
    }
    // One tap hatches one creature; a saved lucky egg (if any) is spent on that single hatch.
    const forced = savedLucky(this.saved.luckyEggs, this.best, this.rules);
    const match = bringsMatch(this.saved);
    let result = spawnEggs(this.board, this.rng, this.best, this.rules, forced, match);
    if (forced > 0 && result.events.length > 0) this.saved = { ...this.saved, luckyEggs: Math.max(0, this.saved.luckyEggs - 1) };
    if (hatchesTwo(this.saved)) {
      // Baby Thumpadon stomps out a second egg when there is room.
      const second = spawnEggs(result.board, this.rng, this.best, this.rules, 0, match);
      result = { board: second.board, events: [...result.events, ...second.events] };
      this.tweens.killTweensOf(this.buddies);
      this.buddies.setY(0); // every hop starts and ends on the ground
      this.tweens.add({ targets: this.buddies, y: -26, duration: 110, yoyo: true, ease: 'Quad.Out' });
    }
    this.apply(result.board, result.events, null);
    this.updateEggButton();
  }

  private onDown(index: number, pointer: Phaser.Input.Pointer): void {
    if (this.drag) return; // only one finger drags at a time
    this.settle();
    if (!this.board.cells[index]) return; // empty cell: nothing
    audioBus.play('tap');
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
        view.container.setDepth(1000);
        this.pieceLayer.bringToTop(view.container);
        view.container.setScale(DRAG_SCALE);
      }
      this.setJarActive(true);
    }
    const view = this.views.get(d.from);
    if (view) view.container.setPosition(pointer.worldX + d.offX, pointer.worldY + d.offY);
    this.jarButton.setScale(this.overJar(pointer.worldX, pointer.worldY) ? 1.15 : 1);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    const d = this.drag;
    if (!d || pointer.id !== d.pointerId) return;
    this.drag = null;
    if (!d.dragging) {
      this.onTap(d.from);
      return;
    }
    this.setJarActive(false);
    if (this.overJar(pointer.worldX, pointer.worldY) && this.board.cells[d.from]) {
      this.sellPiece(d.from);
      return;
    }
    const target = cellAtPoint(this.layout, pointer.worldX, pointer.worldY);
    if (target !== null && target !== d.from && !this.board.cells[target] && this.board.cells[d.from]) {
      const moved = moveTo(this.board, d.from, target);
      if (moved.events.length > 0) {
        this.board = moved.board;
        this.updateTug();
        this.persist();
        this.slideTo(d.from, target);
        return;
      }
    }
    if (target !== null && target !== d.from) {
      const result = dragMerge(this.board, d.from, target, this.rules, this.secretUnlocked());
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
    if (d.dragging) {
      this.setJarActive(false);
      this.snapBack(d.from);
    }
  }

  /** Slide a dragged creature into its new empty cell, then settle there. Nothing new is made, so no reveal. */
  private slideTo(from: number, to: number): void {
    const view = this.views.get(from);
    if (!view) {
      this.reconcile();
      return;
    }
    const { x, y } = cellCenter(this.layout, to);
    this.busy = true;
    audioBus.play('drop');
    const gen = ++this.generation;
    this.tweens.add({
      targets: view.container,
      x,
      y,
      scale: 1,
      duration: MOVE_MS,
      ease: 'Sine.Out',
      onComplete: () => {
        if (gen === this.generation) this.finish();
      },
    });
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
      audioBus.play('nope');
      this.shake(index);
      return;
    }
    this.apply(result.board, result.events, null);
  }

  // ---------------------------------------------------------------- animation

  /** True once this player has found the unlock form; until then the other secret combos do nothing. */
  private secretUnlocked(): boolean {
    return giantsUnlocked(this.found, this.rules);
  }

  /** Update the sim right away, then let the pictures catch up. The pictures are settled to the old board first. */
  private apply(board: Board, events: BoardEvent[], draggedFrom: number | null): void {
    // Pictures show the old board here (settled), except a dragged piece that has already been placed.
    this.board = board;
    this.updateTug();
    this.updateEggButton();
    this.best = updateBest(this.best, events, this.rules);
    // The Mega 8 moment plays only the first time this giant gets there, so it is worked out before the best is updated.
    const fed = events.find((e) => e.type === 'mega');
    const firstTop = fed?.type === 'mega' && fed.mega >= this.data_.secret.mega.max && (this.saved.mega[fed.kind] ?? 0) < this.data_.secret.mega.max;
    const reached = Object.entries(megaReached(events));
    if (reached.length > 0) {
      const mega = { ...this.saved.mega };
      for (const [kind, level] of reached) mega[kind] = Math.max(mega[kind] ?? 0, level);
      this.saved = { ...this.saved, mega };
    }
    const champions = championKinds(events);
    if (champions.length > 0) {
      this.saved = {
        ...this.saved,
        champions: [...this.saved.champions, ...champions.filter((k) => !this.saved.champions.includes(k))],
      };
    }
    // The very first unlock form gets the long entrance; worked out before it is counted as found.
    const firstSecret = !this.secretUnlocked() && events.some((e) => e.type === 'secret' && e.kind === this.rules.secret?.unlock);
    // Secrets have their own entrance instead of the reveal.
    this.pendingReveal = newlyFound(events.filter((e) => e.type !== 'secret' && e.type !== 'mega'), this.found);
    for (const made of creaturesMade(events)) this.found.add(`${made.kind}:${made.level}`);
    // The first unlock form opens the giant bosses, so the next fight may just have changed.
    if (firstSecret) this.updateTug();
    // What the action did for the friends goes out in the same save as the action.
    this.tendFriends({ events });
    this.persist();
    const steps = planAnimation(events, draggedFrom);
    this.busy = true;
    const gen = ++this.generation;
    if (steps.length > 0 && steps[0]!.type === 'champion') this.playChampion(steps[0]!, draggedFrom, gen);
    else if (steps.length > 0 && steps[0]!.type === 'secret') this.playSecret(steps[0]!, draggedFrom, firstSecret, gen);
    else if (steps.length > 0 && steps[0]!.type === 'mega') this.playMega(steps[0]!, draggedFrom, firstTop, gen);
    else if (steps.length > 0 && steps[0]!.type === 'rescue') this.playRescue(steps[0]!, gen);
    else if (steps.length > 0 && steps[0]!.type === 'hatch') this.playHatches(steps, gen);
    else this.playHops(steps, 0, gen);
  }

  /**
   * Champion: both level 10s fly together onto the target cell, a gold burst, and the champion pops in bigger with its
   * crown, then settles as a normal piece. About 1 s. The pictures are copies on the overlay layer (no scrim), so any
   * tap settles it.
   */
  private playChampion(step: Extract<AnimStep, { type: 'champion' }>, draggedFrom: number | null, gen: number): void {
    const layer = this.revealLayer;
    const radius = this.pieceRadius({ kind: step.kind, level: step.level });
    const cell = this.layout.cell;
    const target = cellCenter(this.layout, step.to);
    const starts = [step.from, step.to].map((index) => cellCenter(this.layout, draggedFrom === index ? step.to : index));
    const pair = [step.from, step.to].map((index, n) => {
      this.destroyView(index);
      const art = makeCreatureArt(this, this.data_, step.kind, step.level, radius, { labelPx: Math.round(cell * 0.3) });
      return this.add.container(starts[n]!.x, starts[n]!.y, [art]);
    });
    layer.add(pair);
    const alive = (): boolean => gen === this.generation;
    const fly = 350;
    const pop = 450;
    pair.forEach((pic, n) => {
      this.tweens.add({
        targets: pic,
        x: target.x,
        y: target.y,
        scale: 1.15,
        duration: fly,
        ease: 'Sine.InOut',
        onComplete: n === 0 ? () => crown() : undefined,
      });
    });
    const crown = (): void => {
      if (!alive()) return;
      audioBus.play('champion');
      pair.forEach((pic) => pic.destroy());
      this.sparkleBurst(target.x, target.y, cell * 1.4, layer);
      const burst = this.add.star(target.x, target.y, 12, radius * 0.8, radius * 2, 0xffd600, 0.45);
      layer.add(burst);
      this.tweens.add({ targets: burst, scale: 1.8, alpha: 0, angle: 90, duration: pop, ease: 'Quad.Out', onComplete: () => burst.destroy() });
      this.destroyView(step.to);
      const view = this.makeView(step.to, { kind: step.kind, level: step.level, champion: true });
      view.container.setScale(1.7);
      this.tweens.add({ targets: view.container, scale: 1, duration: pop, ease: 'Back.Out', onComplete: () => this.gate(gen) });
    };
  }

  /** A secret monster's entrance (see secretEntrance.ts). `busy` stays true so a tap or a new action ends it. */
  private playSecret(step: Extract<AnimStep, { type: 'secret' }>, draggedFrom: number | null, first: boolean, gen: number): void {
    const parents = [
      { kind: step.a, index: step.from },
      { kind: step.b, index: step.to },
    ].map((p) => {
      const at = cellCenter(this.layout, draggedFrom === p.index ? step.to : p.index);
      return { kind: p.kind, level: step.level, x: at.x, y: at.y };
    });
    this.destroyView(step.from);
    this.destroyView(step.to);
    const end = (): void => this.endSecret(gen);
    playSecretEntrance(this, {
      data: this.data_,
      layer: this.revealLayer,
      kind: step.kind,
      mega: step.mega ?? 0,
      first,
      parents,
      cell: { ...cellCenter(this.layout, step.to), size: this.layout.cell },
      pieceRadius: this.pieceRadius({ kind: step.kind, level: step.level }),
      alive: () => gen === this.generation,
      onSkip: end,
      onDone: end,
    });
  }

  /** The entrance is over (finished or skipped): no overlay, shake or tween left, the monster in his cell. */
  private endSecret(gen: number): void {
    if (gen !== this.generation) return;
    this.settle(true);
    this.updateGift(); // the rainbow egg may be waiting for him
  }

  /**
   * A giant eats a champion: it shrinks into his mouth with a chomp, a flash in his colour, then he roars with the screen
   * shaking and his new badge and size pop in. The first time he reaches the top Mega level it is the full-screen moment
   * instead (see megaFinale.ts). The sim and the save are done already; `busy` stays true so a tap ends it.
   */
  private playMega(step: Extract<AnimStep, { type: 'mega' }>, draggedFrom: number | null, firstTop: boolean, gen: number): void {
    const layer = this.revealLayer;
    const cell = this.layout.cell;
    const target = cellCenter(this.layout, step.to);
    const radius = this.pieceRadius({ kind: step.kind, level: step.level });
    // The champion's picture is the one that was not the giant; whichever was dragged already sits at the target.
    const championAt = this.views.get(step.from)?.key.startsWith(`${step.eaten}:`) ? step.from : step.to;
    const championStart = cellCenter(this.layout, draggedFrom === championAt ? step.to : championAt);
    this.destroyView(step.from);
    this.destroyView(step.to);
    const before = this.makeView(step.to, { kind: step.kind, level: step.level, mega: step.mega - 1 });
    before.dirty = true;
    const champion = this.add.container(championStart.x, championStart.y, [
      makeCreatureArt(this, this.data_, step.eaten, this.data_.elements.maxLevel, radius, { champion: true, labelPx: Math.round(cell * 0.3) }),
    ]);
    layer.add(champion);
    const local = before.sprite?.launchPoint() ?? { x: cell * 0.15, y: -cell * 0.35 };
    const mouth = { x: target.x + local.x, y: target.y + local.y };
    const t = feedTimeline();
    const alive = (): boolean => gen === this.generation;
    const end = (): void => this.endMega(gen);
    audioBus.play('chomp');
    this.tweens.add({ targets: champion, x: mouth.x, y: mouth.y, scaleX: 0.08, scaleY: 0.05, angle: 40, duration: t.chompMs, ease: 'Quad.In', onComplete: () => champion.destroy() });
    this.tweens.add({ targets: before.container, scaleX: 1.08, scaleY: 0.9, duration: t.chompMs / 2, delay: t.chompMs / 2, yoyo: true });

    // A tap anywhere skips to the finished board.
    if (!firstTop) {
      const w = this.scale.width;
      const blocker = this.add.rectangle(w / 2, WORLD_HEIGHT / 2, w, WORLD_HEIGHT, 0, 0.001).setInteractive();
      blocker.on('pointerdown', end);
      layer.addAt(blocker, 0);
    } else {
      // The finale's scrim is the skip; it starts at once, over the chomp.
      playMegaFinale(this, {
        data: this.data_,
        layer,
        kind: step.kind,
        mega: step.mega,
        cell: { ...target, size: cell },
        pieceRadius: radius,
        alive,
        onSkip: end,
        onDone: end,
      });
      layer.bringToTop(champion);
      this.time.delayedCall(t.chompMs, () => {
        if (alive()) this.destroyView(step.to);
      });
      return;
    }

    this.time.delayedCall(t.flashAt, () => {
      if (!alive()) return;
      const flash = this.add.circle(target.x, target.y, cell * 0.8, colorForKind(this.data_, step.kind), 0.45).setScale(0.3);
      layer.add(flash);
      this.tweens.add({ targets: flash, scale: 1.8, alpha: 0, duration: 420, ease: 'Quad.Out', onComplete: () => flash.destroy() });
      this.sparkleBurst(mouth.x, mouth.y, cell, layer);
    });
    this.time.delayedCall(t.roarAt, () => {
      if (!alive()) return;
      this.destroyView(step.to);
      const view = this.makeView(step.to, { kind: step.kind, level: step.level, mega: step.mega });
      view.dirty = true; // he roars, grows and pops his badge
      view.sprite?.play('roar', { rate: 0.85 });
      audioBus.play('megaRoar', step.mega);
      this.cameras.main.shake(650, 0.006 + 0.001 * step.mega, true);
      this.settleSize(view, step.mega);
      if (view.mega) {
        view.mega.badgePop = 0.4;
        this.tweens.add({ targets: view.mega, badgePop: 1.6, duration: 200, delay: t.badgeAt - t.roarAt, yoyo: false, ease: 'Back.Out', onComplete: () => this.tweens.add({ targets: view.mega, badgePop: 1, duration: 180 }) });
      }
    });
    this.time.delayedCall(t.endMs, end);
  }

  /** The new size pops in: from the old Mega size, a little past the new one, then settles. His feet stay put. */
  private settleSize(view: PieceView, mega: number): void {
    const { max } = this.data_.secret.mega;
    const target: Phaser.GameObjects.Components.Transform | undefined = view.sprite?.image ?? (view.container.list[1] as Phaser.GameObjects.Container | undefined);
    if (!target) return;
    if (!view.sprite) {
      this.tweens.add({ targets: view.container, scale: { from: 0.9, to: 1 }, duration: 300, ease: 'Back.Out' });
      return;
    }
    const full = target.scaleX;
    const from = (full * megaScale(mega - 1, max)) / megaScale(mega, max);
    target.setScale(from);
    this.tweens.add({ targets: target, scaleX: full, scaleY: full, duration: 320, ease: 'Back.Out', easeParams: [3] });
  }

  /** The feeding is over (finished or skipped): no overlay, shake or tween left, the giant in his cell. */
  private endMega(gen: number): void {
    if (gen !== this.generation) return;
    this.settle(true);
  }

  /** The stuck creature poofs in a sparkle and pops in as its new self (or just vanishes when the cell is emptied). */
  private playRescue(step: Extract<AnimStep, { type: 'rescue' }>, gen: number): void {
    const { x, y } = cellCenter(this.layout, step.index);
    const c = this.layout.cell;
    this.sparkleBurst(x, y, c);
    this.destroyView(step.index);
    if (step.cleared) {
      this.time.delayedCall(SPARKLE_MS, () => this.gate(gen));
      return;
    }
    const view = this.makeView(step.index, { kind: step.kind, level: step.level });
    view.container.setScale(HATCH_START_SCALE);
    this.tweens.add({ targets: view.container, scale: 1, duration: hatchTimings(1)[0]!.pop, ease: 'Back.Out', onComplete: () => this.gate(gen) });
  }

  /** Every empty cell gets an egg that drops, wobbles, cracks and pops its creature out. Pictures only; the sim is done. */
  private playHatches(steps: AnimStep[], gen: number): void {
    const hatches = steps.filter((s): s is Extract<AnimStep, { type: 'hatch' }> => s.type === 'hatch');
    const timings = hatchTimings(hatches.length);
    hatches.forEach((step, n) => this.hatchEgg(step, timings[n]!, n === hatches.length - 1, gen));
  }

  private hatchEgg(step: Extract<AnimStep, { type: 'hatch' }>, t: HatchTiming, isLast: boolean, gen: number): void {
    const { x, y } = cellCenter(this.layout, step.index);
    const c = this.layout.cell;
    const lucky = step.lucky;
    const fill = lucky ? LUCKY_SHELL : EGG_SHELL;
    const edge = lucky ? LUCKY_SHELL_EDGE : EGG_SHELL_EDGE;
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (lucky) parts.push(this.add.circle(0, 0, c * 0.42, 0xfff176, 0.55));
    const eggPic = makePropImage(this, lucky ? 'egg_lucky' : 'egg', c * 0.75);
    if (eggPic) {
      parts.push(eggPic);
    } else {
      parts.push(this.add.ellipse(0, 0, c * 0.5, c * 0.62, fill).setStrokeStyle(lucky ? 7 : 5, edge));
      parts.push(this.add.circle(-c * 0.07, -c * 0.1, c * 0.05, lucky ? 0xffffff : 0xffcc80));
      parts.push(this.add.circle(c * 0.08, c * 0.04, c * 0.06, lucky ? 0xfff59d : 0xa5d6a7));
      parts.push(this.add.circle(-c * 0.04, c * 0.16, c * 0.045, lucky ? 0xffffff : 0x90caf9));
    }
    const egg = this.add.container(x, y - c * EGG_DROP_HEIGHT, parts).setAlpha(0).setScale(0.7);
    this.fxLayer.add(egg);
    const alive = (): boolean => gen === this.generation;
    const pop = (): void => {
      if (!alive()) return;
      egg.destroy();
      audioBus.play('hatch');
      if (lucky) audioBus.play('lucky');
      if (!eggPic) this.shellHalves(x, y, c, fill, edge, t.pop);
      else if (!lucky) this.sparkleBurst(x, y, c * 0.6);
      this.destroyView(step.index);
      const view = this.makeView(step.index, { kind: step.kind, level: step.level, lucky });
      view.container.setScale(HATCH_START_SCALE);
      if (lucky) this.sparkleBurst(x, y, c);
      this.tweens.add({ targets: view.container, scale: 1, duration: t.pop, ease: 'Back.Out', onComplete: isLast ? () => this.gate(gen) : undefined });
    };
    const crack = (): void => {
      if (!alive()) return;
      const g = this.add.graphics().setVisible(!eggPic);
      g.lineStyle(6, 0x5d4037, 1);
      g.beginPath();
      g.moveTo(-c * 0.22, 0);
      g.lineTo(-c * 0.11, -c * 0.08);
      g.lineTo(0, c * 0.06);
      g.lineTo(c * 0.11, -c * 0.08);
      g.lineTo(c * 0.22, 0);
      g.strokePath();
      egg.add(g);
      this.tweens.add({ targets: egg, angle: { from: -7, to: 7 }, duration: t.crack / 6, yoyo: true, repeat: 2, onComplete: pop });
    };
    const wobble = (): void => {
      if (!alive()) return;
      egg.setScale(1);
      this.tweens.add({ targets: egg, angle: { from: -12, to: 12 }, duration: t.wobble / 4, yoyo: true, repeat: 1, ease: 'Sine.InOut', onComplete: () => { egg.setAngle(0); crack(); } });
    };
    this.tweens.add({ targets: egg, y, alpha: 1, scale: 1, duration: t.drop, delay: t.delay, ease: 'Quad.In', onComplete: wobble });
  }

  /** Two shell halves fly apart and fade. */
  private shellHalves(x: number, y: number, c: number, fill: number, edge: number, ms: number): void {
    const r = c * 0.28;
    const top = this.add.arc(x, y, r, 180, 360, false, fill).setStrokeStyle(5, edge);
    const bottom = this.add.arc(x, y, r, 0, 180, false, fill).setStrokeStyle(5, edge);
    this.fxLayer.add([top, bottom]);
    const fly = (half: Phaser.GameObjects.Arc, dx: number, dy: number, angle: number): void => {
      this.tweens.add({ targets: half, x: x + dx, y: y + dy, angle, alpha: 0, duration: ms, ease: 'Quad.Out', onComplete: () => half.destroy() });
    };
    fly(top, -c * 0.25, -c * 0.3, -50);
    fly(bottom, c * 0.25, c * 0.3, 50);
  }

  /** Gold stars and diamonds burst out of a lucky egg. Simple shapes, destroyed when they fade. */
  private sparkleBurst(x: number, y: number, c: number, layer: Phaser.GameObjects.Container = this.fxLayer): void {
    for (let n = 0; n < SPARKLE_COUNT; n++) {
      const a = (n / SPARKLE_COUNT) * Math.PI * 2 + 0.3;
      const dist = c * (0.42 + 0.12 * (n % 3));
      const color = n % 2 === 0 ? 0xffd600 : 0xfffde7;
      const s = n % 2 === 0 ? this.add.star(x, y, 4, c * 0.03, c * 0.1, color) : this.add.rectangle(x, y, c * 0.09, c * 0.09, color).setAngle(45);
      s.setStrokeStyle(2, 0xff8f00);
      layer.add(s);
      this.tweens.add({
        targets: s,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        angle: 120,
        scale: 0.3,
        alpha: 0,
        duration: SPARKLE_MS,
        ease: 'Quad.Out',
        onComplete: () => s.destroy(),
      });
    }
  }

  /** Only finish when the animation that just ended still belongs to the current action. */
  private gate(gen: number): void {
    if (gen === this.generation) this.finish();
  }

  private playHops(steps: AnimStep[], i: number, gen: number): void {
    const hops = steps.filter((st): st is Extract<AnimStep, { type: 'hop' }> => st.type === 'hop');
    const durations = stepDurations(
      hops.length,
      hops.map((h) => (h.mix ? HOP_MIX_MS : undefined)),
    );
    this.playHop(hops, durations, i, gen);
  }

  private playHop(hops: Extract<AnimStep, { type: 'hop' }>[], durations: number[], i: number, gen: number): void {
    if (gen !== this.generation) return;
    const step = hops[i];
    if (!step) {
      this.finish();
      return;
    }
    const hopper = this.views.get(step.from);
    const last = i === hops.length - 1;
    const duration = durations[i]!;
    const land = (): void => {
      if (gen !== this.generation) return;
      audioBus.play(step.mix ? 'mix' : 'merge', step.level);
      this.destroyView(step.from);
      this.destroyView(step.to);
      const view = this.makeView(step.to, { kind: step.kind, level: step.level });
      const boost = chainSquashBoost(i);
      view.container.setScale(LAND_SQUASH_X + boost, LAND_SQUASH_Y - boost);
      this.tweens.add({
        targets: view.container,
        scaleX: 1,
        scaleY: 1,
        duration: LAND_POP_MS,
        ease: 'Back.Out',
        onComplete: last ? () => this.gate(gen) : undefined,
      });
      if (!last) this.playHop(hops, durations, i + 1, gen);
    };
    if (step.mix && step.parents) this.swirl(step.to, step.parents, duration, gen);
    if (!hopper || step.skipTravel) {
      if (step.mix) this.time.delayedCall(duration, land);
      else land();
      return;
    }
    hopper.container.setDepth(1000);
    this.pieceLayer.bringToTop(hopper.container);
    const from = cellCenter(this.layout, step.from);
    const to = cellCenter(this.layout, step.to);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration,
      ease: 'Sine.InOut',
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        if (gen !== this.generation) return;
        const t = tween.getValue() ?? 0;
        hopper.container.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - 4 * HOP_ARC * t * (1 - t));
      },
      onComplete: land,
    });
  }

  /** Two blobs in the parent colors twist inward at the destination and fade into the hybrid. Pure decoration. */
  private swirl(index: number, parents: [string, string], duration: number, gen: number): void {
    const { x, y } = cellCenter(this.layout, index);
    const cell = this.layout.cell;
    const blobs = parents.map((p) => this.add.circle(x, y, cell * SWIRL_BLOB, this.colorFor(p), 0.95).setStrokeStyle(4, 0xffffff));
    this.fxLayer.add(blobs);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration,
      ease: 'Sine.In',
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        if (gen !== this.generation) return;
        const t = tween.getValue() ?? 0;
        const radius = cell * SWIRL_RADIUS * (1 - t);
        blobs.forEach((b, n) => {
          const a = n * Math.PI + t * Math.PI * 2 * SWIRL_TURNS;
          b.setPosition(x + Math.cos(a) * radius, y + Math.sin(a) * radius).setScale(1 + t * 0.6).setAlpha(1 - t * 0.3);
        });
      },
      onComplete: () => blobs.forEach((b) => b.destroy()),
    });
  }

  private finish(): void {
    this.busy = false;
    this.reconcile();
    if (this.pendingReveal.length > 0) {
      const found = this.pendingReveal;
      this.pendingReveal = [];
      this.playReveal(found);
    }
  }

  /**
   * The first-time reveal: a soft scrim, the new creatures grow from their cells to the middle of the screen (side by
   * side, at most six), sparkle, bounce, then shrink back and fade. About 1.3 s in all, never more than REVEAL_MS.
   * `busy` stays true so a new action settles (and removes) it; a tap on the scrim ends it and is used up by that.
   */
  private playReveal(found: FoundCreature[]): void {
    const w = this.scale.width;
    const shown = found.slice(0, 6);
    const { size, points } = revealLayout(shown.length, w, WORLD_HEIGHT);
    if (shown.length === 0 || size <= 0) return;
    this.busy = true;
    const gen = ++this.generation;
    const layer = this.revealLayer;
    const scrim = this.add.rectangle(w / 2, WORLD_HEIGHT / 2, w, WORLD_HEIGHT, 0x2b1d3a, 1).setAlpha(0).setInteractive();
    scrim.on('pointerdown', () => this.endReveal(gen));
    layer.add(scrim);
    this.tweens.add({ targets: scrim, alpha: 0.6, duration: 200, ease: 'Sine.Out' });
    this.tweens.add({ targets: scrim, alpha: 0, duration: REVEAL_SHRINK_MS, delay: REVEAL_GROW_MS + REVEAL_BOUNCE_MS });
    shown.forEach((f, n) => {
      const from = cellCenter(this.layout, f.index);
      const to = points[n]!;
      const art = makeCreatureArt(this, this.data_, f.kind, f.level, size / 1.95, { labelPx: Math.round(size * 0.3) });
      const startScale = Math.min(1, this.layout.cell / size);
      const pic = this.add.container(from.x, from.y, [art]).setScale(startScale);
      layer.add(pic);
      const last = n === shown.length - 1;
      this.tweens.add({
        targets: pic,
        x: to.x,
        y: to.y,
        scale: 1,
        duration: REVEAL_GROW_MS,
        ease: 'Back.Out',
        onComplete: () => {
          if (gen !== this.generation) return;
          this.sparkleBurst(to.x, to.y, size, layer);
          this.tweens.add({
            targets: pic,
            scaleX: 1.08,
            scaleY: 0.94,
            duration: REVEAL_BOUNCE_MS / 4,
            yoyo: true,
            repeat: 1,
            ease: 'Sine.InOut',
            onComplete: () => {
              if (gen !== this.generation) return;
              this.tweens.add({
                targets: pic,
                x: from.x,
                y: from.y,
                scale: startScale,
                alpha: 0,
                duration: REVEAL_SHRINK_MS,
                ease: 'Sine.In',
                onComplete: last ? () => this.endReveal(gen) : undefined,
              });
            },
          });
        },
      });
    });
    // Safety net: whatever happens, the reveal is gone (and input free) by REVEAL_MS.
    this.time.delayedCall(REVEAL_MS, () => this.endReveal(gen));
  }

  /** Remove the reveal now (finished, skipped or timed out). Does nothing when it belongs to an older action. */
  private endReveal(gen: number): void {
    if (gen !== this.generation) return;
    this.generation++;
    for (const child of [...this.revealLayer.list]) this.tweens.killTweensOf(child);
    this.tweens.killTweensOf(this.revealLayer);
    this.revealLayer.removeAll(true);
    this.busy = false;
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

  /** The player reached a fight level with a bigger board: the creatures keep their rows and columns. */
  growTo(cols: number, rows: number): void {
    this.settle();
    // Cells get smaller as the board grows and places get new numbers, so every picture is made again.
    for (const index of [...this.views.keys()]) this.destroyView(index);
    this.board = resizeBoard(this.board, cols, rows);
    this.placeFixtures();
    this.buildGrid();
    this.reconcile();
    this.persist();
  }
}
