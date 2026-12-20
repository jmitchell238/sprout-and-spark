import { describe, expect, it } from 'vitest';
import { cameFromHub, HUB_FLAG, HUB_URL } from '../src/platform/hub';

describe('cameFromHub', () => {
  it('is true for ?from=hub', () => {
    expect(cameFromHub('', '?from=hub', null)).toBe(true);
    expect(cameFromHub('', '?x=1&from=hub', null)).toBe(true);
  });
  it('is true when the referrer is the hub', () => {
    expect(cameFromHub('https://jmitchell238.github.io/arcade-hub/', '', null)).toBe(true);
    expect(cameFromHub('https://jmitchell238.github.io/arcade-hub/index.html?x', '', null)).toBe(true);
  });
  it('is true when the session flag is already set', () => {
    expect(cameFromHub('', '', '1')).toBe(true);
  });
  it('is false otherwise', () => {
    expect(cameFromHub('', '', null)).toBe(false);
    expect(cameFromHub('https://example.com/', '?from=other', null)).toBe(false);
    expect(cameFromHub('https://jmitchell238.github.io/sprout-and-spark/', '', '0')).toBe(false);
    expect(cameFromHub('', '?from=hubby', null)).toBe(false);
  });
  it('exposes the hub address and flag name', () => {
    expect(HUB_URL).toBe('https://jmitchell238.github.io/arcade-hub/');
    expect(HUB_FLAG).toBe('ss-from-hub');
  });
});
