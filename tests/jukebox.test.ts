import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJukebox, createShuffle, type Place } from '../src/audio/jukebox';
import { songFiles } from '../src/audio/songs';

describe('createShuffle', () => {
  it('plays every song before any repeats and never the one just played', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const shuffle = createShuffle(ids, null);
    const played: string[] = [];
    for (let i = 0; i < 40; i++) {
      const id = shuffle.pick(ids, played.at(-1))!;
      shuffle.take(id);
      expect(id).not.toBe(played.at(-1));
      played.push(id);
    }
    for (let i = 0; i < 40; i += 4) expect(new Set(played.slice(i, i + 4)).size).toBe(4);
  });
  it('carries the round over from the last visit and copes with one song only', () => {
    expect(createShuffle(['a', 'b', 'c'], ['c', 'x']).pick(['a', 'b', 'c'])).toBe('c');
    expect(createShuffle(['a'], null).pick(['a'], 'a')).toBe('a');
    expect(createShuffle(['a'], null).pick([])).toBeNull();
  });
});

class FakeAudio {
  static all: FakeAudio[] = [];
  src = '';
  volume = 1;
  paused = true;
  currentTime = 0;
  private handlers: Record<string, () => void> = {};
  constructor() { FakeAudio.all.push(this); }
  addEventListener(type: string, fn: () => void): void { this.handlers[type] = fn; }
  play(): Promise<void> { this.paused = false; return Promise.resolve(); }
  pause(): void { this.paused = true; }
  end(): void { this.paused = true; this.handlers['ended']?.(); }
}

describe('jukebox', () => {
  const store = new Map<string, unknown>();
  const saved = new Map<string, string>();
  let online = true;
  let on = true;
  const places: Record<string, Place> = {
    menu: { ids: ['m1', 'm2'], gap: [10, 10] },
    play: { ids: ['p1', 'p2', 'p3'], gap: [10, 10] },
    boss: { ids: ['b1', 'b2'], gap: [2, 2], interlude: true },
  };
  const files = Object.fromEntries(Object.values(places).flatMap((p) => p.ids).map((id) => [id, `/g/music/${id}.mp3`]));
  const urls = new Map<string, string>();
  const make = () => createJukebox({ game: 't', files, places, enabled: () => on, random: () => 0.1 });
  const settle = async (ms = 2000): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
  const sounding = (): FakeAudio[] => FakeAudio.all.filter((a) => !a.paused && a.src.startsWith('blob:song'));

  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudio.all = [];
    store.clear();
    saved.clear();
    online = true;
    on = true;
    const g = globalThis as Record<string, unknown>;
    g.Audio = FakeAudio;
    g.localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
    g.caches = {
      open: async () => ({
        match: async (url: string) => (store.has(url) ? { blob: async () => store.get(url) } : undefined),
        put: async (url: string) => void store.set(url, url),
        keys: async () => [...store.keys()].map((url) => ({ url })),
        delete: async (r: { url: string }) => store.delete(r.url),
      }),
    };
    vi.stubGlobal('fetch', async (url: string) => {
      if (!online) throw new Error('offline');
      return { ok: true, status: 200, clone: () => ({}), blob: async () => url };
    });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      const url = typeof blob === 'string' ? `blob:song:${String(blob)}` : 'blob:silence';
      urls.set(url, String(blob));
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    const g = globalThis as Record<string, unknown>;
    delete g.Audio;
    delete g.localStorage;
    delete g.caches;
  });

  it('waits for the tap, then plays a song of the place and caches all of them', async () => {
    const box = make();
    expect(FakeAudio.all).toHaveLength(0);
    box.unlock();
    await settle();
    expect(places['menu']!.ids).toContain(box.status().current);
    expect(sounding()).toHaveLength(1);
    expect(store.size).toBe(7);
  });

  it('the saved switches at boot neither play nor download anything', async () => {
    const box = make();
    box.refresh();
    await settle();
    expect(FakeAudio.all).toHaveLength(0);
    expect(store.size).toBe(0);
  });

  it('Music switched on after a tap starts without waiting for another', async () => {
    on = false;
    const box = make();
    box.unlock();
    on = true;
    box.refresh();
    await settle();
    expect(sounding()).toHaveLength(1);
  });

  it('a song ends, there is quiet, then a different one', async () => {
    const box = make();
    box.unlock();
    await settle();
    const first = box.status().current;
    sounding()[0]!.end();
    expect(box.status()).toMatchObject({ current: null, waiting: true });
    await settle(11_000);
    expect(box.status().current).not.toBeNull();
    expect(box.status().current).not.toBe(first);
  });

  it('a boss interrupts and the level song carries on afterwards', async () => {
    const box = make();
    box.unlock();
    box.setPlace('play');
    await settle();
    const level = box.status().current;
    const element = sounding()[0]!;
    box.setPlace('boss');
    await settle();
    expect(box.status()).toMatchObject({ held: level });
    expect(places['boss']!.ids).toContain(box.status().current);
    expect(element.paused).toBe(true);
    box.setPlace('play');
    await settle();
    expect(box.status()).toMatchObject({ current: level, held: null });
    expect(sounding()).toEqual([element]);
  });

  it('a delayed place is quiet first', async () => {
    const box = make();
    box.unlock();
    box.setPlace('play');
    await settle();
    box.setPlace('menu', 3);
    await settle();
    expect(box.status()).toMatchObject({ current: null, waiting: true });
    await settle(2000);
    expect(places['menu']!.ids).toContain(box.status().current);
  });

  it('Music off stops at once and on starts again', async () => {
    const box = make();
    box.unlock();
    await settle();
    on = false;
    box.refresh();
    expect(sounding()).toHaveLength(0);
    on = true;
    box.refresh();
    await settle();
    expect(sounding()).toHaveLength(1);
  });

  it('stops while hidden and goes on after', async () => {
    const box = make();
    box.unlock();
    await settle();
    box.pause();
    expect(sounding()).toHaveLength(0);
    box.resume();
    expect(sounding()).toHaveLength(1);
  });

  it('offline it uses a cached song, and with none it stays silent without failing', async () => {
    online = false;
    const box = make();
    box.unlock();
    await settle();
    expect(box.status().current).toBeNull();
    store.set('/g/music/p1.mp3', 'p1');
    await settle(11_000);
    expect(box.status().current).toBe('p1');
  });

  it('turns the level down and up again', async () => {
    const box = make();
    box.unlock();
    await settle();
    box.setLevel(0.3);
    expect(sounding()[0]!.volume).toBeCloseTo(0.3);
    box.setLevel(1);
    expect(sounding()[0]!.volume).toBeCloseTo(1);
  });

  it('builds song addresses under the base path', () => {
    expect(songFiles('/sprout-and-spark/')['carefree']).toBe('/sprout-and-spark/audio/music/carefree.mp3');
  });
});
