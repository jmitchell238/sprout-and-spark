import { describe, expect, it } from 'vitest';
import { allArtKeys, artKey } from '../src/render/artKey';

describe('artKey', () => {
  it('maps elements to <element>_<level>', () => {
    expect(artKey('fire', 1)).toBe('fire_1');
    expect(artKey('water', 7)).toBe('water_7');
    expect(artKey('earth', 10)).toBe('earth_10');
    expect(artKey('air', 3)).toBe('air_3');
  });

  it('maps hybrids to their id at every level', () => {
    expect(artKey('steam', 1)).toBe('steam');
    expect(artKey('dust_bunny', 6)).toBe('dust_bunny');
    expect(artKey('rain_cloud', 10)).toBe('rain_cloud');
    expect(artKey('custom', 2, ['custom'])).toBe('custom');
  });

  it('gives null for unknown kinds and out-of-range levels', () => {
    expect(artKey('plasma', 1)).toBeNull();
    expect(artKey('fire', 0)).toBeNull();
    expect(artKey('fire', 11)).toBeNull();
    expect(artKey('fire', 1.5)).toBeNull();
    expect(artKey('steam', 1, [])).toBeNull();
  });

  it('lists 40 element + 6 hybrid + 3 prop keys without duplicates', () => {
    const keys = allArtKeys();
    expect(keys).toHaveLength(49);
    expect(new Set(keys).size).toBe(49);
  });
});
