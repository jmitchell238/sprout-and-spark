/** Recorded clips (made with ElevenLabs, see tools/SOUND.md). Pure helpers: nothing here touches the browser. */
import type { Cue } from './sfx';
import type { TrackId } from './music';

export interface ClipEntry {
  file: string;
  gain: number;
}

export interface ClipManifest {
  sfx: Partial<Record<string, ClipEntry>>;
  music: Partial<Record<string, ClipEntry>>;
}

export const EMPTY_MANIFEST: ClipManifest = { sfx: {}, music: {} };

function entries(raw: unknown): Record<string, ClipEntry> {
  const out: Record<string, ClipEntry> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const v = value as { file?: unknown; gain?: unknown } | null;
    if (!v || typeof v.file !== 'string' || v.file.length === 0) continue;
    const gain = typeof v.gain === 'number' && v.gain > 0 && v.gain <= 2 ? v.gain : 1;
    out[id] = { file: v.file, gain };
  }
  return out;
}

/** Read manifest.json defensively: anything odd gives an empty list, so the synth plays. */
export function parseManifest(raw: unknown): ClipManifest {
  if (!raw || typeof raw !== 'object') return { sfx: {}, music: {} };
  const r = raw as { sfx?: unknown; music?: unknown };
  return { sfx: entries(r.sfx), music: entries(r.music) };
}

/** The recorded entry for a cue, or null (then the synth cue plays). */
export function sfxClip(manifest: ClipManifest, cue: Cue): ClipEntry | null {
  return manifest.sfx[cue] ?? null;
}

export function musicClip(manifest: ClipManifest, id: TrackId): ClipEntry | null {
  return manifest.music[id] ?? null;
}

/**
 * Playback speed for a recorded cue. Merge and mix rise from 1.0 (level 1) to 1.6 (level 10);
 * a shot uses its element bend (about 0.7 to 1.25); everything else plays as recorded.
 */
export function clipRate(cue: Cue, arg = 1): number {
  if (cue === 'merge' || cue === 'mix') {
    const level = Math.min(10, Math.max(1, Math.round(arg)));
    return 1 + (level - 1) * (0.6 / 9);
  }
  if (cue === 'shoot') return Math.min(1.5, Math.max(0.6, arg > 0 ? arg : 1));
  return 1;
}

/** 'clip' when a decoded buffer is ready, otherwise 'synth' (missing file, failed load, or still loading). */
export function chooseSource(entry: ClipEntry | null, loaded: boolean): 'clip' | 'synth' {
  return entry && loaded ? 'clip' : 'synth';
}

/** Where a clip lives. `base` is import.meta.env.BASE_URL. */
export function clipUrl(base: string, file: string): string {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${b}audio/${file}`;
}
