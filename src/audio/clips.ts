/** Recorded effects (made with ElevenLabs, see tools/SOUND.md). Pure helpers: nothing here touches the browser. */
import type { Cue } from './sfx';

export interface ClipTake {
  file: string;
  gain: number;
  /** Playback speed that brings this take to the pitch of the others (1 when left out). */
  rate?: number;
}

export interface ClipEntry extends ClipTake {
  /** Other recordings of the same sound; one is picked each time. */
  variants?: ClipTake[];
}

export interface ClipManifest {
  sfx: Partial<Record<string, ClipEntry>>;
}

export const EMPTY_MANIFEST: ClipManifest = { sfx: {} };

/** Gains above 1 lift the quiet recordings; anything wilder is a mistake. */
const MAX_GAIN = 8;

function take(value: unknown): ClipTake | null {
  const v = value as { file?: unknown; gain?: unknown; rate?: unknown } | null;
  if (!v || typeof v.file !== 'string' || v.file.length === 0) return null;
  const gain = typeof v.gain === 'number' && v.gain > 0 && v.gain <= MAX_GAIN ? v.gain : 1;
  const rate = typeof v.rate === 'number' && v.rate >= 0.5 && v.rate <= 2 ? v.rate : undefined;
  return rate === undefined ? { file: v.file, gain } : { file: v.file, gain, rate };
}

/** Read manifest.json defensively: anything odd gives an empty list, so the synth plays. */
export function parseManifest(raw: unknown): ClipManifest {
  const sfx: Record<string, ClipEntry> = {};
  const listed = (raw as { sfx?: unknown } | null)?.sfx;
  if (listed && typeof listed === 'object') {
    for (const [id, value] of Object.entries(listed as Record<string, unknown>)) {
      const entry = take(value);
      if (!entry) continue;
      const more = (value as { variants?: unknown }).variants;
      const variants = Array.isArray(more) ? more.map(take).filter((t): t is ClipTake => !!t) : [];
      sfx[id] = variants.length ? { ...entry, variants } : entry;
    }
  }
  return { sfx };
}

/** The recorded entry for a cue, or null (then the synth cue plays). */
export function sfxClip(manifest: ClipManifest, cue: Cue): ClipEntry | null {
  return manifest.sfx[cue] ?? null;
}

export function takes(entry: ClipEntry): ClipTake[] {
  const { variants = [], ...first } = entry;
  return [first, ...variants];
}

/** One of the takes that are ready, never the one just played unless it is the only one. */
export function pickTake(ready: readonly ClipTake[], last: string | undefined, random: number): ClipTake | null {
  const pool = ready.length > 1 ? ready.filter((t) => t.file !== last) : ready;
  return pool[Math.min(pool.length - 1, Math.floor(random * pool.length))] ?? null;
}

/** Sounds heard all the time wander a little in pitch and loudness, so they do not grate. */
const WANDERS: ReadonlySet<Cue> = new Set<Cue>(['tap', 'drop', 'hit', 'shoot', 'button', 'chomp']);

export function wanders(cue: Cue): boolean {
  return WANDERS.has(cue);
}

/**
 * Playback speed for a recorded cue. Merge and mix rise from 1.0 (level 1) to 1.6 (level 10); a shot uses its element
 * bend (about 0.7 to 1.25); the giant roar gets deeper with each Mega level (1 to 8); everything else plays as recorded.
 */
export function clipRate(cue: Cue, arg = 1): number {
  if (cue === 'merge' || cue === 'mix') {
    const level = Math.min(10, Math.max(1, Math.round(arg)));
    return 1 + (level - 1) * (0.6 / 9);
  }
  if (cue === 'megaRoar') return 1 - (Math.min(8, Math.max(1, Math.round(arg))) - 1) * (0.25 / 7);
  if (cue === 'shoot') return Math.min(1.5, Math.max(0.6, arg > 0 ? arg : 1));
  return 1;
}

/** Where a clip lives. `base` is import.meta.env.BASE_URL. */
export function clipUrl(base: string, file: string): string {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${b}audio/${file}`;
}
