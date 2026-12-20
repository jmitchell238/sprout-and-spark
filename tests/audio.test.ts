import { describe, expect, it } from 'vitest';
import { AudioBus } from '../src/audio/audio';
import { TRACKS, eventsAt, loopSeconds, midiToFreq, parseNotes, stepSeconds, stepTime, trackForScene } from '../src/audio/music';
import { CUE_GAP, cueLength, cueVoices, mergeFreq, mergeMidi, shootBend, type Cue } from '../src/audio/sfx';

const CUES: Cue[] = ['tap', 'drop', 'merge', 'mix', 'champion', 'hatch', 'lucky', 'buy', 'sell', 'nope', 'shoot', 'hit', 'win', 'lose', 'button', 'page'];

describe('music helpers', () => {
  it('turns notes into frequencies', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(midiToFreq(81)).toBeCloseTo(880);
    expect(midiToFreq(60)).toBeCloseTo(261.63, 1);
  });
  it('parses note text with lengths and rests', () => {
    const { notes, steps } = parseNotes('C5 -:2 E5:3 F#4');
    expect(steps).toBe(7);
    expect(notes.map((n) => [n.step, n.midi, n.len])).toEqual([
      [0, 72, 1],
      [3, 76, 3],
      [6, 66, 1],
    ]);
    expect(() => parseNotes('H9')).toThrow();
  });
  it('times steps from the tempo', () => {
    const meadow = TRACKS.meadow;
    expect(stepSeconds(meadow)).toBeCloseTo(60 / meadow.bpm / 2);
    expect(stepTime(meadow, 8)).toBeCloseTo(8 * stepSeconds(meadow));
    expect(loopSeconds(meadow)).toBeCloseTo(meadow.steps * stepSeconds(meadow));
  });
  it('has two whole-bar loops of 16 to 32 bars that stay inside their length', () => {
    for (const track of Object.values(TRACKS)) {
      expect(track.steps % 8).toBe(0);
      expect(track.steps / 8).toBeGreaterThanOrEqual(16);
      expect(track.steps / 8).toBeLessThanOrEqual(32);
      for (const n of [...track.lead, ...track.bass]) expect(n.step).toBeLessThan(track.steps);
      expect(eventsAt(track, 0).lead).not.toBeNull();
    }
    expect(TRACKS.battle.bpm).toBeGreaterThan(TRACKS.meadow.bpm);
  });
  it('picks a track per scene', () => {
    for (const s of ['Title', 'Board', 'Shop', 'Book', 'Map', 'Settings']) expect(trackForScene(s)).toBe('meadow');
    expect(trackForScene('Fight')).toBe('battle');
    expect(trackForScene('Boot')).toBeNull();
    expect(trackForScene('Debug')).toBeNull();
  });
});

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
      expect(cueLength(cue)).toBeLessThanOrEqual(1.5);
      for (const v of voices) {
        expect(v.peak).toBeLessThanOrEqual(0.7);
        expect(v.from).toBeGreaterThan(0);
      }
    }
    expect(CUE_GAP.shoot).toBeGreaterThan(0);
  });
});

describe('audio bus in Node', () => {
  it('never makes an audio context, and remembers the wanted track', () => {
    const bus = new AudioBus();
    bus.unlock();
    expect(bus.unlocked).toBe(false);
    bus.play('merge', 3);
    bus.enterScene('Board');
    expect(bus.track).toBe('meadow');
    bus.enterScene('Boot');
    expect(bus.track).toBe('meadow');
    bus.enterScene('Fight');
    expect(bus.track).toBe('battle');
    expect(bus.playing).toBeNull();
    bus.setSettings({ sound: false, music: false });
  });
});
