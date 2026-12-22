import { createStore, get, set } from 'idb-keyval';
import { SAVE_PREFIX } from '../save/keys';

/**
 * On-device event log (ported from Leafguard). The last 2000 lines are kept, saved to their own IndexedDB store about
 * every 2 seconds and when the page hides, and shared from the grown-up screen. Web and email addresses are cut out of
 * every line. Nothing here may throw or make the game wait.
 */
export type Level = 'info' | 'warn' | 'error';

export const LOG_CAPACITY = 2000;
const MAX_MESSAGE = 600;
const MAX_DATA = 400;

/** Where lines are kept between launches. The device uses IndexedDB; tests pass memory. */
export interface LogStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export interface LoggerOptions {
  capacity?: number;
  /** Milliseconds since this page started. */
  elapsed?: () => number;
  wall?: () => Date;
  store?: LogStore | null;
  flushMs?: number;
  later?: (run: () => void, ms: number) => void;
}

/** Keep the path of an address but not the site (it can hold an account name), and drop email addresses. */
export function scrub(text: string): string {
  return text.replace(/\b(?:https?|file|blob):\/\/[^/\s"')]*/gi, '').replace(/[^\s@"'()<>]+@[^\s@"'()<>/]+\.[A-Za-z]{2,}/g, '[email]');
}

function safeText(value: unknown, max: number): string {
  let text: string;
  try {
    text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  } catch {
    try {
      text = String(value);
    } catch {
      text = '[unprintable]';
    }
  }
  text = scrub(text.replace(/[\r\n]+/g, ' '));
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/** `+12345ms 2026-12-22T14:03:22.123Z INFO [scene] message {"a":1}` */
export function formatLine(elapsed: number, wall: Date, level: Level, category: string, message: string, data?: unknown): string {
  let stamp: string;
  try {
    stamp = wall.toISOString();
  } catch {
    stamp = '0000-00-00T00:00:00.000Z';
  }
  const ms = Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed)) : 0;
  const extra = data === undefined ? '' : ` ${safeText(data, MAX_DATA)}`;
  return `+${ms}ms ${stamp} ${level.toUpperCase()} [${safeText(category, 24)}] ${safeText(message, MAX_MESSAGE)}${extra}`;
}

export function createLogger(options: LoggerOptions = {}) {
  const capacity = options.capacity ?? LOG_CAPACITY;
  const elapsed = options.elapsed ?? (() => (typeof performance !== 'undefined' ? performance.now() : 0));
  const wall = options.wall ?? (() => new Date());
  const store = options.store ?? null;
  const flushMs = options.flushMs ?? 2000;
  const later =
    options.later ??
    ((run: () => void, ms: number): void => {
      setTimeout(run, ms);
    });
  let lines: string[] = [];
  let dirty = false;
  let timer = false;
  let started = false;
  let launch = 0;

  function trim(): void {
    if (lines.length > capacity + 256) lines = lines.slice(-capacity);
  }

  function schedule(): void {
    if (timer || !store) return;
    timer = true;
    try {
      later(() => {
        timer = false;
        void flush();
      }, flushMs);
    } catch {
      timer = false;
    }
  }

  async function flush(): Promise<void> {
    if (!store || !started || !dirty) return;
    dirty = false;
    try {
      await store.set('log', lines.slice(-capacity));
    } catch {
      dirty = true;
    }
  }

  function write(level: Level, category: string, message: string, data?: unknown): void {
    try {
      lines.push(formatLine(elapsed(), wall(), level, category, message, data));
      trim();
      dirty = true;
      schedule();
    } catch {
      // never throw
    }
  }

  return {
    log: (category: string, message: string, data?: unknown): void => write('info', category, message, data),
    warn: (category: string, message: string, data?: unknown): void => write('warn', category, message, data),
    error: (category: string, message: string, data?: unknown): void => write('error', category, message, data),
    /** Load the lines kept from earlier launches and add the "=== launch N ===" line. Safe to call once. */
    async start(): Promise<number> {
      if (started) return launch;
      let prior: string[] = [];
      let count = 0;
      if (store) {
        try {
          const stored = await store.get('log');
          if (Array.isArray(stored)) prior = stored.filter((entry): entry is string => typeof entry === 'string').slice(-capacity);
        } catch {
          prior = [];
        }
        try {
          const n = await store.get('launch');
          count = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : 0;
        } catch {
          count = 0;
        }
      }
      launch = count + 1;
      if (store) {
        try {
          await store.set('launch', launch);
        } catch {
          // keep going without the counter
        }
      }
      started = true;
      let stamp = '';
      try {
        stamp = wall().toISOString();
      } catch {
        stamp = '';
      }
      lines = [...prior, `=== launch ${launch} === ${stamp}`, ...lines];
      trim();
      dirty = true;
      schedule();
      return launch;
    },
    lines: (): string[] => lines.slice(-capacity),
    text: (): string => lines.slice(-capacity).join('\n'),
    flush,
    /** Forget every line (and the saved copy). */
    async clear(): Promise<void> {
      lines = [];
      dirty = false;
      if (!store) return;
      try {
        await store.set('log', []);
      } catch {
        // ignore
      }
      write('info', 'log', `cleared (launch ${launch})`);
    },
    launch: (): number => launch,
  };
}

export type Logger = ReturnType<typeof createLogger>;

function deviceLogStore(): LogStore | null {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = createStore(`${SAVE_PREFIX}-log`, 'kv');
    return { get: async (key) => get(key, db), set: async (key, value) => set(key, value, db) };
  } catch {
    return null;
  }
}

/** The one logger for the running game. */
export const logger: Logger = createLogger({ store: deviceLogStore() });

export function log(category: string, message: string, data?: unknown): void {
  logger.log(category, message, data);
}
export function logWarn(category: string, message: string, data?: unknown): void {
  logger.warn(category, message, data);
}
export function logError(category: string, message: string, data?: unknown): void {
  logger.error(category, message, data);
}

/** Rate limit: everything passes for `openMs` after start, then at most `perSecond` per second. */
export function createRateLimiter(perSecond: number, openMs: number, startedAt = 0) {
  let windowStart = -Infinity;
  let used = 0;
  return (now: number): boolean => {
    if (now - startedAt < openMs) return true;
    if (now - windowStart >= 1000) {
      windowStart = now;
      used = 0;
    }
    if (used >= perSecond) return false;
    used += 1;
    return true;
  };
}
