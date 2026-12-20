import { describe, expect, it } from 'vitest';
import { SETTINGS_KEY, defaultSettings, loadSettings, parseSettings, storeSettings, toggled, type TextStorage } from '../src/save/settings';
import { SAVE_PREFIX } from '../src/save/keys';

function fake(): TextStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('settings', () => {
  it('start with sound and music on', () => {
    expect(defaultSettings()).toEqual({ sound: true, music: true });
    expect(parseSettings(null)).toEqual({ sound: true, music: true });
  });
  it('read broken or partial text as defaults', () => {
    expect(parseSettings('nope{')).toEqual({ sound: true, music: true });
    expect(parseSettings('{"sound":false}')).toEqual({ sound: false, music: true });
    expect(parseSettings('{"sound":"no","music":0}')).toEqual({ sound: true, music: true });
    expect(parseSettings('null')).toEqual({ sound: true, music: true });
  });
  it('toggle one switch at a time without changing the original', () => {
    const s = defaultSettings();
    expect(toggled(s, 'music')).toEqual({ sound: true, music: false });
    expect(s.music).toBe(true);
  });
  it('round trip through storage under the shared prefix, apart from the saves', () => {
    const st = fake();
    expect(SETTINGS_KEY.startsWith(SAVE_PREFIX)).toBe(true);
    storeSettings(st, { sound: false, music: true });
    expect([...st.data.keys()]).toEqual([SETTINGS_KEY]);
    expect(loadSettings(st)).toEqual({ sound: false, music: true });
  });
  it('survive missing or throwing storage', () => {
    expect(loadSettings(null)).toEqual(defaultSettings());
    const bad: TextStorage = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(loadSettings(bad)).toEqual(defaultSettings());
    expect(() => storeSettings(bad, defaultSettings())).not.toThrow();
    expect(() => storeSettings(null, defaultSettings())).not.toThrow();
  });
});
