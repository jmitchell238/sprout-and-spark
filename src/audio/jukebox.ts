/**
 * Background music: whole songs in a shuffled order with a quiet gap between them, each place with its own list.
 * Songs are not part of the install. They are fetched one by one after the first tap into their own cache (which
 * survives game updates) and played from a blob: URL, because iPhone Safari cannot play a song out of a cache.
 */

export interface Place {
  /** Songs that suit this place. */
  ids: readonly string[];
  /** Seconds of quiet between songs, [from, to]. */
  gap: readonly [number, number];
  /** A short visit (a fight, a boss): the song it interrupts carries on afterwards. */
  interlude?: boolean;
}

/** Sets a player's level by another road than `volume`, which iPhone ignores. */
export type LevelSetter = (level: number) => void;

export interface JukeboxOptions {
  /** Names the song cache and the saved order. */
  game: string;
  /** Song id to URL. */
  files: Readonly<Record<string, string>>;
  places: Readonly<Record<string, Place>>;
  /** Is the Music switch on? */
  enabled: () => boolean;
  random?: () => number;
  /** Route a player through Web Audio. Null when that cannot be done (yet). */
  attach?: (element: HTMLAudioElement) => LevelSetter | null;
}

export interface JukeboxStatus {
  unlocked: boolean;
  place: string;
  current: string | null;
  held: string | null;
  waiting: boolean;
  paused: boolean;
  time: number;
  level: number;
}

export interface Shuffle {
  /** The next song among those available, never `avoid` unless it is the only one. */
  pick(available: readonly string[], avoid?: string): string | null;
  /** Call once the song has really started. */
  take(id: string): void;
  bag(): string[];
}

const FADE_MS = 1500;
const FADE_STEPS = 15;

/** Every song in the list plays before any repeats. `saved` is what bag() returned last time. */
export function createShuffle(ids: readonly string[], saved: unknown, random: () => number = Math.random): Shuffle {
  let bag = Array.isArray(saved) ? ids.filter((id) => saved.includes(id)).sort((a, b) => saved.indexOf(a) - saved.indexOf(b)) : [];
  const refill = (): void => {
    bag = [...ids];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
  };
  return {
    pick(available, avoid = '') {
      if (!bag.length) refill();
      const ok = (id: string): boolean => available.includes(id);
      const next = bag.find((id) => ok(id) && id !== avoid);
      if (next) return next;
      // Nothing left in this round can be played: any other song of the list that we do have.
      const others = ids.filter((id) => ok(id) && id !== avoid);
      if (others.length) return others[Math.floor(random() * others.length)]!;
      return ids.find(ok) ?? null;
    },
    take(id) {
      bag = bag.filter((x) => x !== id);
    },
    bag: () => [...bag],
  };
}

interface Player {
  element: HTMLAudioElement;
  blobUrl: string | null;
  setter: LevelSetter | null;
  /** 0 to 1, moved by fades. */
  fade: number;
  timer: ReturnType<typeof setInterval> | undefined;
}

export interface Jukebox {
  /** Must run inside a tap or key press. */
  unlock(): void;
  /** The place changed. `delay` seconds of quiet first (for a jingle). */
  setPlace(name: string, delay?: number): void;
  /** Follow the Music switch. */
  refresh(): void;
  /** Overall loudness 0 to 1, for turning the music down under a voice. */
  setLevel(level: number): void;
  /** Wire the taps, page hiding and coming back online. Browser only. */
  listen(): void;
  pause(): void;
  resume(): void;
  status(): JukeboxStatus;
  /** Fetch the other songs, one at a time. */
  fillCache(): Promise<void>;
}

export function createJukebox(options: JukeboxOptions): Jukebox {
  const { game, files, places, enabled, random = Math.random, attach } = options;
  const cacheName = `${game}-music-v1`;
  const orderKey = `${game}-music-order`;
  const lastKey = `${game}-music-last`;
  const shuffles = new Map<string, Shuffle>();
  const fetching = new Map<string, Promise<Blob | null>>();
  let place = Object.keys(places)[0]!;
  let active: Player | null = null;
  let spare: Player | null = null;
  let unlocked = false;
  /** Has the player tapped at all? */
  let tapped = false;
  let current: string | null = null;
  /** The song an interlude interrupted; it waits, paused, in the spare player. */
  let held: string | null = null;
  let last = read(lastKey) ?? '';
  let level = 1;
  let ticket = 0;
  let loading = false;
  let filling = false;
  let gapTimer: ReturnType<typeof setTimeout> | null = null;
  let gapLeft = 0;
  let gapStarted = 0;
  let silent: string | null = null;

  const hidden = (): boolean => typeof document !== 'undefined' && !!document.hidden;
  const here = (): Place => places[place]!;
  const fits = (): boolean => !!current && here().ids.includes(current);

  function read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // private mode
    }
  }

  function order(): Shuffle {
    let shuffle = shuffles.get(place);
    if (!shuffle) {
      let saved: unknown = null;
      try {
        saved = JSON.parse(read(`${orderKey}-${place}`) ?? 'null');
      } catch {
        // first visit
      }
      shuffle = createShuffle(here().ids, saved, random);
      shuffles.set(place, shuffle);
    }
    return shuffle;
  }

  const openCache = (): Promise<Cache | null> =>
    typeof caches === 'undefined' ? Promise.resolve(null) : caches.open(cacheName).catch(() => null);

  /** The song's bytes, from the cache or else the network (and then cached). */
  function getSong(id: string): Promise<Blob | null> {
    const running = fetching.get(id);
    if (running) return running;
    const url = files[id]!;
    const job = (async () => {
      const cache = await openCache();
      const hit = cache ? await cache.match(url) : undefined;
      if (hit) return hit.blob();
      const response = await fetch(url);
      if (!response.ok || response.status === 206) return null;
      if (cache) await cache.put(url, response.clone()).catch(() => undefined);
      return response.blob();
    })()
      .catch(() => null)
      .finally(() => fetching.delete(id));
    fetching.set(id, job);
    return job;
  }

  async function cachedIds(): Promise<string[]> {
    const cache = await openCache();
    if (!cache) return [];
    const ids = Object.keys(files);
    const hits = await Promise.all(ids.map((id) => cache.match(files[id]!)));
    return ids.filter((_, i) => hits[i]);
  }

  async function fillCache(): Promise<void> {
    if (filling || typeof caches === 'undefined') return;
    filling = true;
    try {
      const cache = await openCache();
      if (!cache) return;
      // Songs no longer in the game give their space back.
      const wanted = Object.values(files);
      for (const request of await cache.keys()) {
        if (!wanted.some((file) => request.url.endsWith(file))) await cache.delete(request);
      }
      for (const id of Object.keys(files)) {
        if (!enabled()) break;
        if (!(await cache.match(files[id]!))) await getSong(id);
      }
    } catch {
      // try again next visit
    } finally {
      filling = false;
    }
  }

  function apply(player: Player): void {
    player.setter ??= attach?.(player.element) ?? null;
    const value = Math.max(0, Math.min(1, player.fade * level));
    if (player.setter) player.setter(value);
    else player.element.volume = value;
  }

  function stopFade(player: Player): void {
    clearInterval(player.timer);
    player.timer = undefined;
  }

  function forget(player: Player): void {
    stopFade(player);
    player.element.pause();
    if (!player.blobUrl) return;
    // Let go of the song before its address is withdrawn, or the player logs a failed load.
    player.element.removeAttribute?.('src');
    player.element.load?.();
    URL.revokeObjectURL(player.blobUrl);
    player.blobUrl = null;
  }

  function fadeTo(player: Player, to: 0 | 1, done?: () => void): void {
    stopFade(player);
    const from = player.fade;
    let step = 0;
    player.timer = setInterval(() => {
      step++;
      player.fade = from + ((to - from) * step) / FADE_STEPS;
      apply(player);
      if (step >= FADE_STEPS) {
        stopFade(player);
        done?.();
      }
    }, FADE_MS / FADE_STEPS);
  }

  /** Quieten the player that is being left; `keep` only pauses it, for the song to carry on later. */
  function leave(player: Player, keep: boolean): void {
    // iPhone without Web Audio ignores volume: nothing to fade, so stop at once.
    const probe = player.element.volume;
    player.element.volume = 0.5;
    const settable = !!player.setter || player.element.volume === 0.5;
    player.element.volume = probe;
    const done = (): void => (keep ? player.element.pause() : forget(player));
    if (!settable) {
      stopFade(player);
      done();
      return;
    }
    fadeTo(player, 0, done);
  }

  function swap(): void {
    [active, spare] = [spare, active];
  }

  function dropHeld(): void {
    if (held && spare) forget(spare);
    held = null;
  }

  function clearGap(): void {
    if (gapTimer) clearTimeout(gapTimer);
    gapTimer = null;
    gapLeft = 0;
  }

  const gapMs = (): number => (here().gap[0] + random() * (here().gap[1] - here().gap[0])) * 1000;

  function wait(ms = gapMs()): void {
    clearGap();
    gapLeft = ms;
    gapStarted = Date.now();
    gapTimer = setTimeout(() => {
      gapTimer = null;
      gapLeft = 0;
      void playNext();
    }, ms);
  }

  async function playNext(): Promise<void> {
    if (!enabled() || !unlocked || hidden() || loading || fits() || !active) return;
    loading = true;
    const mine = ++ticket;
    try {
      const wanted = here().ids;
      let id = order().pick(wanted, last);
      let song = id ? await getSong(id) : null;
      if (mine !== ticket) return;
      if (!song) {
        // Offline: choose among the songs we have, this place's first.
        const have = await cachedIds();
        const fitting = have.filter((x) => wanted.includes(x) && x !== last);
        const others = have.filter((x) => x !== last);
        const pool = fitting.length ? fitting : others.length ? others : have;
        id = pool.length ? pool[Math.floor(random() * pool.length)]! : null;
        song = id ? await getSong(id) : null;
      }
      if (mine !== ticket || !enabled() || hidden()) return;
      if (!song || !id) {
        if (!current) wait();
        return;
      }
      if (current && !held) {
        // Crossfade: the old song fades in its own player while the new one comes in.
        swap();
        leave(spare!, false);
      }
      const player: Player = active!;
      forget(player);
      current = id;
      player.blobUrl = URL.createObjectURL(song);
      player.element.src = player.blobUrl;
      player.fade = 0;
      apply(player);
      fadeTo(player, 1);
      try {
        await player.element.play();
      } catch (error) {
        if (mine !== ticket) return;
        forget(player);
        current = null;
        // The browser wants another tap first.
        if ((error as Error)?.name === 'NotAllowedError') unlocked = false;
        else wait();
        return;
      }
      order().take(id);
      last = id;
      write(lastKey, id);
      write(`${orderKey}-${place}`, JSON.stringify(order().bag()));
    } finally {
      if (mine === ticket) loading = false;
    }
  }

  function stop(): void {
    ticket++;
    loading = false;
    clearGap();
    if (active) forget(active);
    if (spare) forget(spare);
    current = null;
    held = null;
  }

  function makePlayer(): Player {
    const element = new Audio();
    const player: Player = { element, blobUrl: null, setter: null, fade: 1, timer: undefined };
    element.addEventListener('ended', () => {
      if (player !== active || !current || !player.blobUrl) return;
      forget(player);
      current = null;
      wait();
    });
    element.addEventListener('error', () => {
      if (player !== active || !current || loading) return;
      forget(player);
      current = null;
      wait();
    });
    return player;
  }

  /** A short silent WAV: playing it inside a tap lets later songs start by themselves. */
  function silence(): string {
    const n = 800;
    const view = new DataView(new ArrayBuffer(44 + n));
    const text = (at: number, value: string): void => {
      for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + n, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 8000, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    text(36, 'data');
    view.setUint32(40, n, true);
    for (let i = 0; i < n; i++) view.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([view.buffer as ArrayBuffer], { type: 'audio/wav' }));
  }

  function playSilence(player: Player): void {
    if (player.blobUrl) return;
    silent ??= silence();
    player.element.src = silent;
    void Promise.resolve(player.element.play()).catch(() => undefined);
  }

  function unlock(): void {
    tapped = true;
    if (unlocked || !enabled() || hidden() || typeof Audio === 'undefined') return;
    unlocked = true;
    active ??= makePlayer();
    spare ??= makePlayer();
    playSilence(active);
    playSilence(spare);
    if (gapTimer) return void fillCache();
    void playNext();
    void fillCache();
  }

  function pause(): void {
    if (gapTimer) {
      clearTimeout(gapTimer);
      gapTimer = null;
      gapLeft = Math.max(0, gapLeft - (Date.now() - gapStarted));
    }
    // A song on its way out is finished with at once.
    if (spare?.timer !== undefined) {
      if (held) {
        stopFade(spare);
        spare.element.pause();
      } else forget(spare);
    }
    active?.element.pause();
  }

  function resume(): void {
    if (!enabled() || !unlocked) return;
    if (current && active) {
      void Promise.resolve(active.element.play()).catch(() => {
        if (active) forget(active);
        current = null;
        unlocked = false;
      });
      if (!fits()) void playNext();
    } else if (gapLeft > 0) wait(gapLeft);
    else void playNext();
  }

  function setPlace(name: string, delay = 0): void {
    if (name === place || !places[name]) return;
    place = name;
    ticket++; // a load for the old place is no longer wanted
    loading = false;
    clearGap();
    const ready = unlocked && enabled() && !!active && !!spare;
    if (ready && held && here().ids.includes(held) && delay === 0) {
      // Back from the interlude: its song carries on where it stopped.
      const leaving = current;
      swap();
      if (leaving) leave(spare!, false);
      else forget(spare!);
      current = held;
      held = null;
      void Promise.resolve(active!.element.play()).catch(() => {
        if (active) forget(active);
        current = null;
        wait();
      });
      fadeTo(active!, 1);
      return;
    }
    if (!here().interlude) dropHeld();
    if (ready && current && (!fits() || delay > 0)) {
      if (here().interlude && !held) {
        held = current;
        swap();
        leave(spare!, true);
      } else if (delay > 0) {
        leave(active!, false);
        swap();
      }
      if (held || delay > 0) current = null;
    }
    if (!unlocked || !enabled()) return;
    if (delay > 0) wait(delay * 1000);
    else if (!fits()) void playNext();
  }

  return {
    unlock,
    setPlace,
    refresh() {
      if (!enabled()) return stop();
      // Only a tap starts the music: the saved switches are applied at boot, long before one.
      if (!unlocked) return tapped ? unlock() : undefined;
      if (!current && !gapTimer) {
        void playNext();
        void fillCache();
      }
    },
    setLevel(next) {
      level = next;
      if (active?.blobUrl) apply(active);
      if (spare?.blobUrl) apply(spare);
    },
    listen() {
      // pointerup, touchend, click and keydown all count as a tap to the browser.
      for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
        window.addEventListener(type, () => unlock(), { capture: true, passive: true });
      }
      document.addEventListener('visibilitychange', () => (hidden() ? pause() : resume()));
      window.addEventListener('online', () => {
        if (unlocked && enabled()) void fillCache();
      });
    },
    pause,
    resume,
    status: () => ({
      unlocked,
      place,
      current,
      held,
      waiting: !!gapTimer,
      paused: active?.element.paused ?? true,
      time: active?.element.currentTime ?? 0,
      level,
    }),
    fillCache,
  };
}
