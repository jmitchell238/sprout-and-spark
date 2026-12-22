import Phaser from 'phaser';
import { setSafe } from '../../platform/update';
import type { GameData } from '../../data/schema';
import { backgroundFor, worldView } from '../../data/worlds';
import { defaultSave, type SaveData } from '../../save/types';
import { audioBus } from '../../audio/audio';
import { MonsterSprite } from '../anim/MonsterSprite';
import { monsterDef } from '../anim/monsterDefs';
import { ART_ENABLED, fitBackground, makeBackground, preloadWorldArt } from '../art';
import { ART_SIZE_PER_RADIUS, INK, makeCreatureArt, makeCrown } from '../draw';
import { WORLD_H } from '../feel';
import { makeBuddy } from '../hatchArt';
import { clampScroll, MAP_TAP_SLOP } from '../map';
import { MegaArt } from '../megaArt';
import { residentAt, valleyResidents, type Resident } from '../valley';

const BACK = { x: 110, y: 110, r: 74 };
/** How far a stomp or a roar makes the others hop. */
const FEEL_IT = 900;

interface Dweller {
  who: Resident;
  view: Phaser.GameObjects.Container;
  monster: MonsterSprite | null;
  mega: MegaArt | null;
  /** Giants take turns: stomp, roar, stomp... */
  taps: number;
}

/**
 * Giant Valley: everybody he has earned lives here (valley.ts). A finger slides along it; a tapped giant stomps or roars
 * and the ones near him hop; anybody else jumps. Nothing here changes the save.
 */
export class ValleyScene extends Phaser.Scene {
  private saved: SaveData = defaultSave();
  private background: Phaser.GameObjects.Image | null = null;
  private sky!: Phaser.GameObjects.Rectangle;
  private field!: Phaser.GameObjects.Container;
  private dwellers: Dweller[] = [];
  private width = 0;
  private press: { id: number; x: number; y: number; scroll: number; dragging: boolean } | null = null;
  private leaving = false;

  constructor() {
    super('Valley');
  }

  init(data: { save?: SaveData }): void {
    this.saved = data?.save ?? defaultSave();
  }

  preload(): void {
    for (let world = 2; world <= Math.max(this.saved.world, this.saved.worldsSeen); world++) preloadWorldArt(this, world);
  }

  create(): void {
    setSafe(false);
    audioBus.enterScene('Map');
    this.leaving = false;
    this.press = null;
    const data = worldView(this.registry.get('data') as GameData, this.saved.world);
    const w = this.scale.width;
    this.sky = this.add.rectangle(w / 2, WORLD_H / 2, w, WORLD_H, 0xc8e6c9);
    this.background = makeBackground(this, backgroundFor(data, 'fight'), w, WORLD_H);
    this.field = this.add.container(0, 0);
    this.build(0);
    const arrow = this.add.graphics();
    arrow.fillStyle(INK, 1).fillTriangle(-38, 0, 8, -40, 8, 40).fillRect(0, -16, 38, 32);
    this.add.container(BACK.x, BACK.y, [this.add.circle(0, 0, BACK.r, 0xffe0b2).setStrokeStyle(8, 0xffb74d), arrow]);
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    const drop = (): void => void (this.press = null);
    this.input.on('pointerupoutside', drop);
    this.input.on('gameout', drop);
    const resize = (): void => {
      const now = this.scale.width;
      this.sky.setPosition(now / 2, WORLD_H / 2).setSize(now, WORLD_H);
      if (this.background) fitBackground(this.background, now, WORLD_H);
      this.build(-this.field.x);
    };
    this.scale.on('resize', resize);
    this.events.once('shutdown', () => this.scale.off('resize', resize));
  }

  private build(scroll: number): void {
    this.tweens.killAll();
    this.field.removeAll(true);
    const data = this.registry.get('data') as GameData;
    const { residents, width } = valleyResidents(this.saved, data, this.scale.width);
    this.width = width;
    this.dwellers = residents.map((who) => this.settle(who, { ...data, ...data.full }));
    this.scrollTo(scroll);
  }

  /** One resident's picture, his feet on the container's middle. */
  private settle(who: Resident, data: GameData): Dweller {
    const shadow = this.add.ellipse(0, 0, who.h * 0.75, who.h * 0.13, 0x263238, 0.22);
    const view = this.add.container(who.x, who.y);
    this.field.add([shadow.setPosition(who.x, who.y), view]);
    if (who.type === 'baby') {
      view.add(makeBuddy(this, data.full, who.kind, who.h));
      if (who.facing === 'left') view.setScale(-1, 1);
      return { who, view, monster: null, mega: null, taps: 0 };
    }
    const def = who.type === 'giant' && ART_ENABLED ? monsterDef(who.kind) : null;
    if (def && this.textures.exists(def.key)) {
      const monster = new MonsterSprite(this, 0, 0, who.h / def.anchors.bodyHeight, def);
      monster.face(who.facing);
      const secret = [...data.full.secret.forms, data.full.secret.finale].find((f) => f.id === who.kind)!;
      const mega = new MegaArt(this, { kind: who.kind, mega: who.mega, color: parseInt(secret.color.slice(1), 16), sprite: monster });
      view.add([mega.back, monster.image, mega.front]);
      mega.update(0);
      return { who, view, monster, mega, taps: 0 };
    }
    const champion = who.type === 'champion';
    const art = makeCreatureArt(this, data, who.kind, who.level, who.h / ART_SIZE_PER_RADIUS, { plain: true, badge: false });
    view.add(art.setY(-who.h * 0.46));
    if (champion) view.add(this.add.container(0, -who.h * 0.7, [makeCrown(this, who.h * 0.17)]));
    return { who, view, monster: null, mega: null, taps: 0 };
  }

  update(_time: number, delta: number): void {
    const w = this.scale.width;
    for (const d of this.dwellers) {
      // Only what can be seen is drawn and moved.
      const x = d.who.x + this.field.x;
      const seen = x > -d.who.h && x < w + d.who.h;
      d.view.setVisible(seen);
      if (!seen || !d.monster) continue;
      d.monster.update(delta);
      d.mega?.update(delta);
    }
  }

  // ---------------------------------------------------------------- touch

  private scrollTo(scroll: number): void {
    this.field.setX(-clampScroll(scroll, this.width, this.scale.width));
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.leaving || this.press) return;
    this.press = { id: p.id, x: p.x, y: p.y, scroll: -this.field.x, dragging: false };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const s = this.press;
    if (!s || s.id !== p.id || !p.isDown) return;
    if (Math.abs(p.x - s.x) > MAP_TAP_SLOP) s.dragging = true;
    if (s.dragging) this.scrollTo(s.scroll - (p.x - s.x));
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const s = this.press;
    if (!s || s.id !== p.id) return;
    this.press = null;
    if (this.leaving || s.dragging) return;
    if (Math.hypot(p.x - BACK.x, p.y - BACK.y) <= BACK.r + 14) {
      this.leaving = true;
      audioBus.play('button');
      this.scene.start('Map', { save: this.saved });
      return;
    }
    const i = residentAt(this.dwellers.map((d) => d.who), p.x - this.field.x, p.y);
    const d = this.dwellers[i];
    if (!d) return;
    if (d.who.type === 'giant') this.perform(d);
    else {
      audioBus.play(d.who.type === 'champion' ? 'merge' : 'tap', 8);
      this.hop(d, 0, 70);
    }
  }

  private perform(d: Dweller): void {
    if (d.monster && d.monster.current !== 'idle') return;
    const roar = d.taps % 2 === 0;
    d.taps++;
    if (d.monster) d.monster.play(roar ? 'roar' : 'stomp', { rate: 0.85 });
    else this.hop(d, 0, 40);
    if (roar) audioBus.play(d.who.mega > 0 ? 'megaRoar' : 'roar', Math.max(1, d.who.mega));
    // The stomp lands, or the roar is at its loudest, about here.
    this.time.delayedCall(400, () => {
      if (!roar) audioBus.play('champion');
      this.cameras.main.shake(roar ? 260 : 340, 0.004 + 0.0008 * d.who.mega);
      for (const other of this.dwellers) {
        const far = Math.abs(other.who.x - d.who.x);
        if (other !== d && other.who.type !== 'giant' && far < FEEL_IT) this.hop(other, far * 0.25, 46);
      }
    });
  }

  private hop(d: Dweller, delay: number, height: number): void {
    if (this.tweens.isTweening(d.view)) return;
    this.tweens.add({ targets: d.view, y: d.who.y - height, delay, duration: 170, yoyo: true, repeat: 1, ease: 'Quad.Out', onComplete: () => d.view.setY(d.who.y) });
  }
}
