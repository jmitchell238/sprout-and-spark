import { describe, expect, it } from 'vitest';
import secret from '../data/secret.json';
import { allArtKeys, artKey, ART_SECRETS, hybridStage } from '../src/render/artKey';

describe('artKey', () => {
  it('maps elements to <element>_<level>', () => {
    expect(artKey('fire', 1)).toBe('fire_1');
    expect(artKey('water', 7)).toBe('water_7');
    expect(artKey('earth', 10)).toBe('earth_10');
    expect(artKey('air', 3)).toBe('air_3');
  });

  it('maps hybrids to their id at every level', () => {
    expect(artKey('steam', 1)).toBe('steam_s1');
    expect(artKey('dust_bunny', 6)).toBe('dust_bunny_s2');
    expect(artKey('rain_cloud', 10)).toBe('rain_cloud_s4');
    expect(artKey('custom', 2, ['custom'])).toBe('custom_s1');
  });

  it('gives null for unknown kinds and out-of-range levels', () => {
    expect(artKey('plasma', 1)).toBeNull();
    expect(artKey('fire', 0)).toBeNull();
    expect(artKey('fire', 11)).toBeNull();
    expect(artKey('fire', 1.5)).toBeNull();
    expect(artKey('steam', 1, [])).toBeNull();
  });

  it('has the same secret ids as data/secret.json', () => {
    expect(ART_SECRETS).toEqual([...secret.forms.map((f) => f.id), secret.finale.id]);
  });

  it('maps secrets to their id at every level from 1 up', () => {
    for (const id of ART_SECRETS) {
      expect(artKey(id, 1)).toBe(id);
      expect(artKey(id, 10)).toBe(id);
      expect(artKey(id, 11)).toBe(id);
      expect(artKey(id, 0)).toBeNull();
      expect(artKey(id, NaN)).toBeNull();
    }
  });

  it('lists 120 element + 120 hybrid stage + 3 prop + 14 secret keys without duplicates', () => {
    const keys = allArtKeys();
    expect(keys).toHaveLength(257);
    expect(new Set(keys).size).toBe(257);
    for (const id of ART_SECRETS) expect(keys).toContain(id);
    expect(keys).toContain('lava_s4');
    expect(keys).not.toContain('lava');
  });

  it('maps hybrid levels to stages 1-3, 4-6, 7-9, 10', () => {
    const want = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4];
    want.forEach((s, i) => expect(hybridStage(i + 1)).toBe(s));
  });

  it('keeps hybridStage sensible for odd input', () => {
    expect(hybridStage(0)).toBe(1);
    expect(hybridStage(-3)).toBe(1);
    expect(hybridStage(NaN)).toBe(1);
    expect(hybridStage(4.9)).toBe(2);
    expect(hybridStage(99)).toBe(4);
  });
});
