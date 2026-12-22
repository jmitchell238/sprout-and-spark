import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { BOB, frameIndexAt, launchWorld, mirrorLaunch, stepPlayback } from '../src/render/anim/animMath';
import { MonsterSprite } from '../src/render/anim/MonsterSprite';
import { allMonsterDefs, monsterDef, MONSTER_ACTIONS } from '../src/render/anim/monsterDefs';

const atlases = import.meta.glob('../public/assets/anim/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

/** A stand-in for the scene: just enough of an image to record what the player does to it. */
function fakeScene() {
  const image = {
    x: 0,
    y: 0,
    frame: '',
    flip: false,
    destroyed: false,
    setOrigin() { return image; },
    setScale() { return image; },
    setFrame(name: string) { image.frame = name; return image; },
    setFlipX(flip: boolean) { image.flip = flip; return image; },
    destroy() { image.destroyed = true; },
  };
  const scene = { add: { image: (x: number, y: number, _key: string, frame: string) => Object.assign(image, { x, y, frame }) } };
  return { scene: scene as unknown as Phaser.Scene, image };
}

const thumpadon = monsterDef('thumpadon')!;
const make = (scale = 1) => {
  const { scene, image } = fakeScene();
  return { sprite: new MonsterSprite(scene, 100, 500, scale, thumpadon), image };
};

describe('frame index', () => {
  it('wraps when looping and ends with -1 when not', () => {
    expect(frameIndexAt(0, 4, 8, false)).toBe(0);
    expect(frameIndexAt(499, 4, 8, false)).toBe(3);
    expect(frameIndexAt(500, 4, 8, false)).toBe(-1);
    expect(frameIndexAt(500, 4, 8, true)).toBe(0);
    expect(frameIndexAt(100, 0, 8, true)).toBe(-1);
  });
});

describe('mirrored launch point', () => {
  it('flips only x around the feet', () => {
    expect(mirrorLaunch({ x: 30, y: -80 }, 'left')).toEqual({ x: -30, y: -80 });
    expect(launchWorld({ x: 100, y: 500 }, { x: 30, y: -80 }, 2, 'right')).toEqual({ x: 160, y: 340 });
    expect(launchWorld({ x: 100, y: 500 }, { x: 30, y: -80 }, 2, 'left')).toEqual({ x: 40, y: 340 });
  });
});

describe('playback step', () => {
  it('ping-pongs idle 0,1,2,3,2,1', () => {
    const seen = Array.from({ length: 8 }, (_, i) => stepPlayback((i * 1000) / 3 + 1, BOB, 3, true, null));
    expect(seen.map((s) => s.frame)).toEqual([0, 1, 2, 3, 2, 1, 0, 1]);
  });
  it('says when a one-shot is over and whether it reached the release frame', () => {
    expect(stepPlayback(0, [0, 1, 2, 3], 6, false, 2)).toEqual({ frame: 0, done: false, released: false });
    expect(stepPlayback(340, [0, 1, 2, 3], 6, false, 2)).toEqual({ frame: 2, done: false, released: true });
    expect(stepPlayback(5000, [0, 1, 2, 3], 6, false, 2)).toEqual({ frame: 3, done: true, released: true });
  });
});

describe('MonsterSprite', () => {
  it('starts on idle_0 and bobs', () => {
    const { sprite, image } = make();
    expect(image.frame).toBe('idle_0');
    const frames: string[] = [];
    for (let i = 0; i < 6; i++) {
      sprite.update(1000 / 3 + 0.01);
      frames.push(image.frame);
    }
    expect(frames).toEqual(['idle_1', 'idle_2', 'idle_3', 'idle_2', 'idle_1', 'idle_0']);
  });

  for (const action of ['stomp', 'roar'] as const) {
    it(`plays ${action} once, releases once on frame 2, then returns to idle`, () => {
      const { sprite, image } = make();
      const shots: { frame: string; action: string }[] = [];
      sprite.onRelease = (_at, name) => shots.push({ frame: image.frame, action: name });
      sprite.play(action);
      for (let i = 0; i < 100; i++) sprite.update(16);
      expect(shots).toEqual([{ frame: `${action}_2`, action }]);
      expect(sprite.current).toBe('idle');
      expect(image.frame.startsWith('idle_')).toBe(true);
    });
  }

  it('still releases when one long frame skips the whole action', () => {
    const { sprite } = make();
    let shots = 0;
    sprite.onRelease = () => shots++;
    sprite.play('roar');
    sprite.update(60_000);
    expect(shots).toBe(1);
    expect(sprite.current).toBe('idle');
  });

  it('keeps an action started from onRelease', () => {
    const { sprite } = make();
    sprite.onRelease = () => {
      sprite.onRelease = null;
      sprite.play('stomp');
    };
    sprite.play('roar');
    sprite.update(60_000);
    expect(sprite.current).toBe('stomp');
  });

  it('plays faster with a rate', () => {
    const { sprite, image } = make();
    sprite.play('roar', { rate: 2 });
    sprite.update((2 * 1000) / thumpadon.actions.roar.fps / 2 + 1);
    expect(image.frame).toBe('roar_2');
  });

  it('gives the launch point from the feet, mirrored when facing left', () => {
    const { sprite, image } = make(2);
    const p = thumpadon.anchors.actions.roar!.launch[2]!;
    sprite.play('roar');
    expect(sprite.launchPoint()).toEqual({ x: 100 + p.x * 2, y: 500 + p.y * 2 });
    sprite.face('left');
    expect(image.flip).toBe(true);
    expect(sprite.launchPoint()).toEqual({ x: 100 - p.x * 2, y: 500 + p.y * 2 });
  });

  it('destroys its image', () => {
    const { sprite, image } = make();
    sprite.destroy();
    expect(image.destroyed).toBe(true);
  });
});

describe('monster sheets', () => {
  it('has Thumpadon and answers null for a sheet that does not exist', () => {
    expect(thumpadon.key).toBe('anim_thumpadon');
    expect(monsterDef('thumpadon_nobody')).toBeNull();
    expect(monsterDef('toString')).toBeNull();
    expect(allMonsterDefs().map((d) => d.id)).toContain('thumpadon');
  });

  for (const def of allMonsterDefs()) {
    it(`${def.id}: anchors and atlas agree`, () => {
      const atlas = atlases[`../public/assets/anim/${def.id}.json`] as {
        frames: Record<string, { sourceSize: { w: number; h: number } }>;
        meta: { size: { w: number; h: number }; origin: { x: number; y: number } };
      };
      const names = Object.keys(atlas.frames);
      for (const action of MONSTER_ACTIONS) {
        const info = def.anchors.actions[action]!;
        const inAtlas = names.filter((n) => n.startsWith(`${action}_`));
        expect(info.frames).toBe(4);
        expect(inAtlas).toEqual(Array.from({ length: info.frames }, (_, n) => `${action}_${n}`));
        expect(info.launch).toHaveLength(info.frames);
        expect(info.release).toBe(action === 'idle' ? null : 2);
      }
      for (const f of Object.values(atlas.frames)) expect(f.sourceSize).toEqual(def.anchors.cell);
      expect(atlas.meta.size.w).toBeLessThanOrEqual(2048);
      expect(atlas.meta.size.h).toBeLessThanOrEqual(2048);
      expect(def.origin).toEqual(atlas.meta.origin);
    });
  }
});
