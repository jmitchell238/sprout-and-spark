import { describe, expect, it } from 'vitest';
import { createFrameStats } from '../src/platform/frames';
import { LOG_CAPACITY, createLogger, createRateLimiter, formatLine, scrub, type LogStore } from '../src/platform/log';

function memory(): LogStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return { data, async get(k) { return data.get(k); }, async set(k, v) { data.set(k, v); } };
}
const wall = () => new Date(Date.UTC(2026, 11, 22, 10, 0, 0));
const make = (store: LogStore | null, capacity?: number) => createLogger({ store, wall, elapsed: () => 5, later: () => undefined, ...(capacity ? { capacity } : {}) });

describe('event log', () => {
  it('keeps 2000 lines at most, newest last', async () => {
    expect(LOG_CAPACITY).toBe(2000);
    const log = make(null, 10);
    await log.start();
    for (let i = 0; i < 600; i++) log.log('t', `n${i}`);
    expect(log.lines()).toHaveLength(10);
    expect(log.lines()[9]).toContain('n599');
  });
  it('survives a restart and counts launches', async () => {
    const store = memory();
    const a = make(store);
    await a.start();
    a.log('t', 'first run');
    await a.flush();
    const b = make(store);
    expect(await b.start()).toBe(2);
    expect(b.text()).toContain('first run');
    expect(b.text()).toContain('=== launch 2 ===');
  });
  it('never throws, with a store that always fails or data that cannot be printed', async () => {
    const bad: LogStore = { get: () => Promise.reject(new Error('no')), set: () => Promise.reject(new Error('no')) };
    const log = make(bad);
    await expect(log.start()).resolves.toBe(1);
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => log.error('t', 'x', loop)).not.toThrow();
    await expect(log.flush()).resolves.toBeUndefined();
    await expect(log.clear()).resolves.toBeUndefined();
  });
  it('clear forgets the saved copy too', async () => {
    const store = memory();
    const log = make(store);
    await log.start();
    log.log('t', 'secret line');
    await log.flush();
    await log.clear();
    await log.flush();
    expect(JSON.stringify(store.data.get('log'))).not.toContain('secret line');
  });
  it('takes web addresses and email addresses out of lines', () => {
    expect(scrub('at x (https://someone.github.io/sprout-and-spark/assets/a.js:1:2)')).toBe('at x (/sprout-and-spark/assets/a.js:1:2)');
    expect(scrub('mail a.b+c@example.com now')).toBe('mail [email] now');
    expect(scrub('open@https://someone.github.io/assets/a.js:1:2')).toBe('open@/assets/a.js:1:2');
    expect(formatLine(1, wall(), 'info', 'c', 'http://localhost:5173/x')).not.toContain('localhost');
  });
  it('rate limits a repeating error', () => {
    const limit = createRateLimiter(3, 0);
    expect([1, 2, 3, 4, 5].map(() => limit(100))).toEqual([true, true, true, false, false]);
    expect(limit(1200)).toBe(true);
  });
});

describe('frame summary', () => {
  it('keeps the worst frame, the count over 50 ms and the average fps, then starts over', () => {
    const f = createFrameStats();
    for (let i = 0; i < 99; i++) f.add(16);
    f.add(80);
    expect(f.take()).toEqual({ frames: 100, seconds: 2, fps: 60, worstMs: 80, over50: 1 });
    expect(f.take()).toBeNull();
  });
  it('ignores the long gap after the page was away', () => {
    const f = createFrameStats();
    f.add(30_000);
    f.add(-1);
    expect(f.take()).toBeNull();
  });
});
