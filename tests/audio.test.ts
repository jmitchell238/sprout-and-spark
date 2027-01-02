import { describe, expect, it } from 'vitest';
import { AudioBus } from '../src/audio/audio';
import { clampScroll, creditsSections } from '../src/render/credits';
import { clipRate, clipUrl, parseManifest, pickTake, sfxClip, takes, wanders } from '../src/audio/clips';
import { PLACES, SONGS, scenePlace, songLines, worldPlace } from '../src/audio/songs';
import worlds from '../data/worlds.json';
import manifestJson from '../public/audio/manifest.json';
import sounds from '../data/sounds.json';
import { CUE_GAP, cueLength, cueVoices, mergeFreq, mergeMidi, shootBend, type Cue } from '../src/audio/sfx';

const CUES: Cue[] = ['tap', 'drop', 'merge', 'mix', 'champion', 'hatch', 'lucky', 'buy', 'sell', 'nope', 'shoot', 'hit', 'win', 'lose', 'button', 'page', 'stomp', 'roar', 'chomp', 'megaRoar'];

describe('sound helpers', () => {
  it('raises the merge pitch with the result level', () => {
    for (let level = 1; level < 10; level++) expect(mergeFreq(level + 1)).toBeGreaterThan(mergeFreq(level));
    expect(mergeMidi(0)).toBe(mergeMidi(1));
    expect(mergeMidi(99)).toBe(mergeMidi(10));
  });
  it('bends each element shot differently', () => {
    const bends = ['fire', 'water', 'earth', 'air'].map(shootBend);
    expect(new Set(bends).size).toBe(4);
    expect(shootBend('steam')).toBe(1);
  });
  it('keeps every cue short, soft and finite', () => {
    for (const cue of CUES) {
      const voices = cueVoices(cue, 5);
      expect(voices.length).toBeGreaterThan(0);
      // The giant roar is the one long, big cue (see mega-render.test.ts).
      expect(cueLength(cue)).toBeLessThanOrEqual(cue === 'megaRoar' ? 2.6 : 1.5);
      for (const v of voices) {
        expect(v.peak).toBeLessThanOrEqual(0.7);
        expect(v.from).toBeGreaterThan(0);
      }
    }
    expect(CUE_GAP.shoot).toBeGreaterThan(0);
  });
});

describe('the secret monster cues', () => {
  it('never stacks roars', () => {
    expect(CUE_GAP.roar).toBeGreaterThanOrEqual(1);
  });
  it('are deep and soft: low, smooth waves only, and fade in', () => {
    for (const cue of ['stomp', 'roar'] as const) {
      for (const v of cueVoices(cue)) {
        expect(['sine', 'triangle']).toContain(v.type);
        expect(Math.max(v.from, v.to ?? v.from)).toBeLessThanOrEqual(300);
      }
    }
    expect(cueVoices('roar').some((v) => (v.attack ?? 0) >= 0.15)).toBe(true);
    expect(cueLength('roar')).toBeGreaterThan(cueLength('stomp'));
  });
  it('have recording prompts', () => {
    for (const id of ['stomp', 'roar']) expect(sounds.sfx.find((s) => s.id === id)?.prompt.length).toBeGreaterThan(0);
  });
});

describe('audio bus in Node', () => {
  it('never makes an audio context, and remembers the wanted songs', () => {
    const bus = new AudioBus();
    bus.unlock();
    expect(bus.unlocked).toBe(false);
    bus.play('merge', 3);
    bus.enterScene('Board', 'mars');
    expect(bus.place).toBe('space');
    bus.enterScene('Boot');
    bus.enterScene('Settings');
    expect(bus.place).toBe('space');
    bus.enterScene('Fight');
    expect(bus.place).toBe('fight');
    bus.leaveFight();
    expect(bus.place).toBe('space');
    bus.enterScene('Title');
    expect(bus.place).toBe('home');
    bus.enterScene('Shop');
    expect(bus.place).toBe('space');
    bus.setSettings({ sound: false, music: false });
  });
});

const onDisk = Object.keys(import.meta.glob('../public/audio/{music,sfx}/*.mp3', { query: '?url' })).map((p) => p.replace('../public/', ''));

describe('where the songs play', () => {
  it('every world has a list of its own choosing', () => {
    for (const world of worlds.worlds) expect(PLACES[worldPlace(world.id)]).toBeDefined();
    expect(worlds.worlds.length).toBe(12);
  });
  it('every list has at least two songs, so nothing loops back to back', () => {
    for (const place of Object.values(PLACES)) expect(new Set(place.ids).size).toBeGreaterThanOrEqual(2);
  });
  it('all eleven songs are used, have their file and are credited', () => {
    expect(SONGS).toHaveLength(11);
    const used = new Set(Object.values(PLACES).flatMap((p) => p.ids));
    expect([...used].sort()).toEqual(SONGS.map((s) => s.id).sort());
    for (const song of SONGS) expect(onDisk).toContain(song.file);
    expect(songLines()).toHaveLength(11);
    for (const song of SONGS) expect(songLines().join(' ')).toContain(song.source);
  });
  it('gives the four space worlds the space songs and fights their own', () => {
    for (const id of ['space', 'sun', 'mars', 'saturn']) expect(PLACES[worldPlace(id)]!.ids).toContain('jellyfish-in-space');
    expect(scenePlace('Fight', 'meadow')).toBe('fight');
    expect(PLACES['fight']!.ids).toEqual(['march-of-the-spoons', 'childrens-march']);
  });
});

describe('the credits screen', () => {
  it('names every song and the effects', () => {
    const words = creditsSections().flatMap((s) => s.paragraphs).join(' ');
    for (const song of SONGS) expect(words).toContain(song.title);
    expect(words).toContain('ElevenLabs');
    expect(clampScroll(999, 500, 800)).toBe(0);
    expect(clampScroll(999, 1500, 800)).toBe(700);
  });
});

describe('recorded clips', () => {
  const manifest = parseManifest({
    sfx: {
      tap: { file: 'sfx/tap.mp3', gain: 0.8, variants: [{ file: 'sfx/tap-1.mp3', gain: 1.2, rate: 0.9 }, { gain: 1 }] },
      bad: { gain: 1 },
      loud: { file: 'sfx/loud.mp3', gain: 99 },
    },
  });
  it('looks clips up and ignores bad entries', () => {
    expect(takes(sfxClip(manifest, 'tap')!)).toEqual([
      { file: 'sfx/tap.mp3', gain: 0.8 },
      { file: 'sfx/tap-1.mp3', gain: 1.2, rate: 0.9 },
    ]);
    expect(sfxClip(manifest, 'merge')).toBeNull();
    expect(manifest.sfx['bad']).toBeUndefined();
    expect(manifest.sfx['loud']?.gain).toBe(1);
    expect(parseManifest(null)).toEqual({ sfx: {} });
    expect(parseManifest('x')).toEqual({ sfx: {} });
  });
  it('never picks the same take twice running', () => {
    const all = takes(sfxClip(manifest, 'tap')!);
    for (const random of [0, 0.5, 0.99]) expect(pickTake(all, 'sfx/tap.mp3', random)!.file).toBe('sfx/tap-1.mp3');
    expect(pickTake(all.slice(0, 1), 'sfx/tap.mp3', 0.5)!.file).toBe('sfx/tap.mp3');
    expect(pickTake([], undefined, 0.5)).toBeNull();
  });
  it('the shipped manifest has every take on disk and variants for the sounds heard all the time', () => {
    const shipped = parseManifest(manifestJson);
    for (const entry of Object.values(shipped.sfx)) for (const t of takes(entry!)) expect(onDisk).toContain(`audio/${t.file}`);
    for (const cue of ['merge', 'tap', 'drop', 'hit', 'shoot'] as const) expect(takes(sfxClip(shipped, cue)!)).toHaveLength(3);
    for (const cue of CUES) expect(sfxClip(shipped, cue)).not.toBeNull();
    expect(wanders('tap')).toBe(true);
    expect(wanders('merge')).toBe(false);
  });
  it('raises merge speed from 1.0 to 1.6 with the level', () => {
    expect(clipRate('merge', 1)).toBeCloseTo(1);
    expect(clipRate('merge', 10)).toBeCloseTo(1.6);
    for (let level = 1; level < 10; level++) expect(clipRate('mix', level + 1)).toBeGreaterThan(clipRate('mix', level));
    expect(clipRate('merge', 99)).toBeCloseTo(1.6);
    expect(clipRate('megaRoar', 8)).toBeCloseTo(0.75);
    expect(clipRate('tap', 7)).toBe(1);
    expect(clipRate('shoot', 0.7)).toBeCloseTo(0.7);
    expect(clipRate('shoot', 0)).toBe(1);
  });
  it('builds urls under the base path', () => {
    expect(clipUrl('/sprout-and-spark/', 'sfx/tap.mp3')).toBe('/sprout-and-spark/audio/sfx/tap.mp3');
    expect(clipUrl('/x', 'manifest.json')).toBe('/x/audio/manifest.json');
  });
});
