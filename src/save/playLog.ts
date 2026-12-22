import type { GameData } from '../data/schema';
import { artKey } from '../render/artKey';
import type { SaveData } from './types';

/**
 * The play log, for tuning the pace: per player, how long they actively played each day and how far into their play
 * each milestone first happened. Kept apart from the game save, with no names or faces. Pure: the clock and the store
 * are passed in.
 */

/** Play counts only this long after the last touch. */
export const IDLE_MS = 60_000;
const MAX_DAYS = 400;
const MAX_FIGHT_MARKS = 1000;
const MAX_REQUEST_MARKS = 1000;

/** `at` is the active seconds played when it first happened; null when that is not known. */
export interface Mark {
  at: number | null;
  date: string;
  how?: 'before' | 'tool';
}

export interface PlayerLog {
  /** Active milliseconds, all together and per local day. */
  total: number;
  days: Record<string, number>;
  milestones: Record<string, Mark>;
  /** Progress that was there when the log first saw this player has been marked. */
  seeded: boolean;
}

export interface PlayData {
  version: 1;
  players: Record<string, PlayerLog>;
}

export interface PlayStore {
  get(): Promise<unknown>;
  set(value: PlayData): Promise<void>;
}

const emptyData = (): PlayData => ({ version: 1, players: {} });
const emptyPlayer = (): PlayerLog => ({ total: 0, days: {}, milestones: {}, seeded: false });

/** The part of (from, to] that is within IDLE_MS after the last touch. */
export function activeMs(from: number, to: number, lastTouch: number | null): number {
  if (lastTouch === null) return 0;
  return Math.max(0, Math.min(to, lastTouch + IDLE_MS) - Math.max(from, lastTouch));
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today and the days before it, newest first. */
export function dayKeys(now: number, count: number): string[] {
  const d = new Date(now);
  return Array.from({ length: count }, (_, i) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime()));
}

/** 'p1' is 'player 1'. */
export function playerName(id: string): string {
  return `player ${id.slice(1)}`;
}

/** '1 h 12 min' or '5 min'. */
export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

// ---------------------------------------------------------------- milestones

const isGiant = (data: GameData, kind: string): boolean => kind === data.full.secret.finale.id || data.full.secret.forms.some((f) => f.id === kind);

/** Every milestone this save shows as reached. */
export function milestoneIds(save: SaveData, data: GameData): string[] {
  const ids = new Set<string>();
  for (const key of save.found) {
    const kind = key.slice(0, key.indexOf(':'));
    ids.add(isGiant(data, kind) ? `giant:${kind}` : `found:${key}`);
  }
  for (let n = 1; n <= Math.min(MAX_FIGHT_MARKS, Math.floor(save.fightLevel / 5)); n++) ids.add(`fight:${n * 5}`);
  for (const g of data.board.growth) if (save.fightLevel >= g.atFightLevel) ids.add(`grid:${g.cols}x${g.rows}`);
  for (const kind of save.champions) ids.add(`champion:${kind}`);
  for (const [kind, level] of Object.entries(save.mega)) for (let n = 1; n <= level; n++) ids.add(`mega:${kind}:${n}`);
  for (let n = 1; n <= Math.min(MAX_REQUEST_MARKS, Math.floor(save.requestsDone / 5)); n++) ids.add(`requests:${n * 5}`);
  return [...ids];
}

/** The character's name in the book, or the id when it has none. */
function creatureName(data: GameData, kind: string, level: number): string {
  const key = artKey(
    kind,
    level,
    data.full.creatures.hybrids.map((h) => h.id),
  );
  return (key && data.journal.entries[key]?.name) || kind;
}

export function milestoneLabel(id: string, data: GameData): string {
  const [type = '', a = '', b = ''] = id.split(':');
  if (type === 'fight') return `Fight level ${a}`;
  if (type === 'requests') return `${a} friend requests done`;
  if (type === 'grid') return `Board grew to ${a.replace('x', ' x ')}`;
  if (type === 'giant') return creatureName(data, a, data.secret.level);
  if (type === 'mega') return `${creatureName(data, a, data.secret.level)} Mega ${b}`;
  if (type === 'champion') return `${creatureName(data, a, data.elements.maxLevel)} became champion`;
  if (type === 'found') return `Found ${creatureName(data, a, Number(b))} (${a}:${b})`;
  return id;
}

// ---------------------------------------------------------------- reading stored data

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** Anything stored to play data; whatever is broken is dropped. */
export function parsePlayData(raw: unknown): PlayData {
  const out = emptyData();
  if (!isRecord(raw) || !isRecord(raw.players)) return out;
  for (const [id, value] of Object.entries(raw.players)) {
    if (!/^p[1-4]$/.test(id) || !isRecord(value)) continue;
    const player = emptyPlayer();
    player.total = amount(value.total);
    player.seeded = value.seeded === true;
    if (isRecord(value.days)) {
      for (const [day, ms] of Object.entries(value.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && amount(ms) > 0) player.days[day] = amount(ms);
    }
    if (isRecord(value.milestones)) {
      for (const [key, mark] of Object.entries(value.milestones)) {
        if (!/^[a-z]+:[a-z0-9_:]+$/.test(key) || !isRecord(mark) || typeof mark.date !== 'string') continue;
        const kept: Mark = { at: typeof mark.at === 'number' && Number.isFinite(mark.at) ? mark.at : null, date: mark.date.slice(0, 10) };
        if (mark.how === 'before' || mark.how === 'tool') kept.how = mark.how;
        player.milestones[key] = kept;
      }
    }
    out.players[id] = player;
  }
  return out;
}

// ---------------------------------------------------------------- recording

export interface PlayLogOptions {
  store: PlayStore | null;
  now: () => number;
  data: GameData;
  onError?: (error: unknown) => void;
}

export function createPlayLog({ store, now, data: game, onError }: PlayLogOptions) {
  let data = emptyData();
  let current: string | null = null;
  let counting = false;
  let visible = true;
  let lastTouch: number | null = null;
  let from = now();
  let dirty = false;
  /** Nothing is written until the stored log has been read, so it cannot be written over. */
  let writable = false;
  let pending: Promise<void> = Promise.resolve();
  const lastSaves: Record<string, SaveData> = {};

  const record = (id: string): PlayerLog => (data.players[id] ??= emptyPlayer());

  /** Count the active time up to now for whoever is playing. */
  function settle(): void {
    const to = now();
    if (current !== null && counting && visible) {
      const ms = activeMs(from, to, lastTouch);
      if (ms > 0) {
        const player = record(current);
        const day = dayKey(to);
        player.total += ms;
        player.days[day] = (player.days[day] ?? 0) + ms;
        dirty = true;
      }
    }
    from = to;
  }

  function mark(id: string, save: SaveData, how?: 'tool'): void {
    settle();
    lastSaves[id] = save;
    const player = record(id);
    const why = player.seeded ? how : 'before';
    player.seeded = true;
    const date = dayKey(now());
    for (const key of milestoneIds(save, game)) {
      if (player.milestones[key]) continue;
      player.milestones[key] = why ? { at: null, date, how: why } : { at: Math.round(player.total / 1000), date };
      dirty = true;
    }
  }

  function write(): Promise<void> {
    if (!store || !writable || !dirty) return pending;
    dirty = false;
    for (const player of Object.values(data.players)) {
      const days = Object.keys(player.days);
      if (days.length > MAX_DAYS) for (const day of days.sort().slice(0, days.length - MAX_DAYS)) delete player.days[day];
    }
    pending = pending
      .then(() => store.set(data))
      .catch((error: unknown) => {
        dirty = true;
        onError?.(error);
      });
    return pending;
  }

  /** Add what was recorded while the stored log was still being read. */
  function merge(stored: PlayData): void {
    for (const [id, old] of Object.entries(stored.players)) {
      const fresh = data.players[id];
      if (fresh) {
        old.total += fresh.total;
        for (const [day, ms] of Object.entries(fresh.days)) old.days[day] = (old.days[day] ?? 0) + ms;
        old.milestones = { ...fresh.milestones, ...old.milestones };
        old.seeded ||= fresh.seeded;
      }
      data.players[id] = old;
    }
  }

  return {
    async load(): Promise<void> {
      if (!store) return;
      try {
        merge(parsePlayData(await store.get()));
        writable = true;
      } catch (error) {
        onError?.(error);
      }
    },
    data: (): PlayData => data,
    setPlayer(id: string | null): void {
      settle();
      current = id;
    },
    /** True on the game's own screens (not the title or the grown-up screens). */
    setCounting(value: boolean): void {
      settle();
      counting = value;
    },
    setVisible(value: boolean): void {
      settle();
      visible = value;
    },
    touch(): void {
      settle();
      lastTouch = from;
    },
    tick(): void {
      settle();
      void write();
    },
    saveLoaded(id: string, save: SaveData): void {
      lastSaves[id] = save;
      if (!record(id).seeded) mark(id, save);
    },
    saveWritten: (id: string, save: SaveData): void => mark(id, save),
    /** A change made with the grown-up tools: not progress the child played for. */
    toolChange: (id: string, save: SaveData): void => mark(id, save, 'tool'),
    flush(): Promise<void> {
      settle();
      return write();
    },
    clear(): Promise<void> {
      settle();
      data = emptyData();
      for (const [id, save] of Object.entries(lastSaves)) mark(id, save);
      writable = true;
      dirty = true;
      return write();
    },
  };
}

export type PlayLog = ReturnType<typeof createPlayLog>;

// ---------------------------------------------------------------- reports

export interface PlayerReport {
  title: string;
  total: string;
  today: string;
  days: { date: string; text: string }[];
  /** Creature kinds and levels found. */
  found: number;
  /** The newest first, '<what>: after <time played>'. */
  milestones: string[];
}

/** What the grown-up screen shows, one entry per player. */
export function screenReport(data: PlayData, ids: readonly string[], now: number, game: GameData, max = 8): PlayerReport[] {
  const keys = dayKeys(now, 7);
  return ids.map((id) => {
    const player = data.players[id] ?? emptyPlayer();
    const marks = Object.entries(player.milestones);
    const notable = marks
      .filter(([key, m]) => !key.startsWith('found:') && m.how !== 'tool')
      .reverse()
      .sort(([, a], [, b]) => (b.at ?? -1) - (a.at ?? -1));
    const seconds = (ms: number): string => duration(ms / 1000);
    return {
      title: `Player ${id.slice(1)}`,
      total: seconds(player.total),
      today: seconds(player.days[keys[0]!] ?? 0),
      days: keys.map((date) => ({ date, text: seconds(player.days[date] ?? 0) })),
      found: marks.filter(([key]) => key.startsWith('found:')).length,
      milestones: notable.slice(0, max).map(([key, m]) => `${milestoneLabel(key, game)}: ${m.at === null ? 'before the log' : `after ${duration(m.at)}`}`),
    };
  });
}

/** The play log as the lines of the shared file (tools/read-log.mjs reads them). */
export function shareLines(data: PlayData, game: GameData): string[] {
  const lines: string[] = [];
  for (const [id, player] of Object.entries(data.players).sort(([a], [b]) => a.localeCompare(b))) {
    const who = playerName(id);
    lines.push(`${who} total ${Math.round(player.total / 1000)} s`);
    for (const day of Object.keys(player.days).sort()) lines.push(`${who} day ${day} ${Math.round(player.days[day]! / 1000)} s`);
    for (const [key, m] of Object.entries(player.milestones).sort(([, a], [, b]) => (a.at ?? -1) - (b.at ?? -1))) {
      const when = m.at !== null ? `at ${m.at} s` : m.how === 'tool' ? 'by-grown-up-tools' : 'before-the-log';
      lines.push(`${who} milestone ${key} ${when} on ${m.date} (${milestoneLabel(key, game)})`);
    }
  }
  return lines;
}
