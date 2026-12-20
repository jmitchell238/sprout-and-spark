/** Music as plain data: two original looping tunes. Nothing here touches the browser. */

export type TrackId = 'meadow' | 'battle';

export interface NoteEvent {
  /** Step the note starts on (one step is an eighth note). */
  step: number;
  /** MIDI note number. */
  midi: number;
  /** Length in steps. */
  len: number;
}

export interface Track {
  id: TrackId;
  bpm: number;
  /** Steps in the loop. One bar is 8 steps. */
  steps: number;
  lead: NoteEvent[];
  bass: NoteEvent[];
}

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C5" is a note, "C#5:2" lasts two steps, "-" or "-:2" is a rest. Returns the notes and how many steps were used. */
export function parseNotes(text: string): { notes: NoteEvent[]; steps: number } {
  const notes: NoteEvent[] = [];
  let step = 0;
  for (const token of text.trim().split(/\s+/)) {
    if (!token) continue;
    const [name = '', lenText] = token.split(':');
    const len = lenText ? Number(lenText) : 1;
    if (name !== '-') {
      const match = /^([A-G])([#b]?)(\d)$/.exec(name);
      if (!match) throw new Error(`music: bad note ${token}`);
      const shift = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
      notes.push({ step, midi: 12 * (Number(match[3]) + 1) + SEMITONE[match[1]!]! + shift, len });
    }
    step += len;
  }
  return { notes, steps: step };
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** A bass line: for each bar, notes at the given offsets (in steps) taken from the bar's root plus a semitone shift. */
function bassFrom(roots: readonly number[], pattern: ReadonlyArray<readonly [number, number, number]>): NoteEvent[] {
  const out: NoteEvent[] = [];
  roots.forEach((root, bar) => {
    for (const [offset, shift, len] of pattern) out.push({ step: bar * 8 + offset, midi: root + shift, len });
  });
  return out;
}

function make(id: TrackId, bpm: number, melody: string, roots: readonly number[], pattern: ReadonlyArray<readonly [number, number, number]>): Track {
  const parsed = parseNotes(melody);
  return { id, bpm, steps: parsed.steps, lead: parsed.notes, bass: bassFrom(roots, pattern) };
}

// Meadow: slow and sunny, C major, 16 bars (bar roots C A F G | C E F G | F G C A | F G C C).
const MEADOW = make(
  'meadow',
  92,
  `E5 G5 E5 C5 E5:2 G5:2   A5:2 G5 E5 C5:2 E5:2   A5 C6 A5 F5 A5:2 C6:2   B5:2 A5 G5 D5:2 -:2
   E5 G5 C6 G5 E6:2 D6:2   B5 G5 E5 G5 B5:2 G5:2   A5 F5 C5 F5 A5:2 G5:2   D6:2 B5:2 G5:2 -:2
   C6:2 A5 F5 A5:2 C6:2    B5:2 G5 D5 G5:2 B5:2    C6 B5 A5 G5 E5:2 G5:2   A5:2 E5:2 C5:2 E5:2
   F5 A5 C6 A5 F6:2 E6:2   D6 B5 G5 B5 D6:2 B5:2   E6:2 C6 G5 E5 G5 C6:2   G5:2 E5:2 C5:4`,
  [48, 45, 41, 43, 48, 40, 41, 43, 41, 43, 48, 45, 41, 43, 48, 48],
  [[0, 0, 3], [4, 7, 3]],
);

// Battle: a little bouncier, G major, 16 bars (bar roots G E C D | G E C D | G E C D | G C D G).
const BATTLE = make(
  'battle',
  112,
  `G5 B5 D6 B5 G5 B5 D6:2   E5 G5 B5 G5 E5 G5 B5:2   C6 E6 C6 G5 E5 G5 C6:2   D6 A5 F#5 A5 D6:2 -:2
   G5 B5 D6 G6 F#6:2 D6:2   E6 D6 B5 G5 E5:2 G5:2   E5 G5 C6 E6 D6 C6 B5 G5   A5:2 F#5:2 D5:2 -:2
   B5:2 D6 B5 G5:2 B5:2     B5:2 G5 E5 G5:2 B5:2    C6:2 G5 E5 G5 C6 E6:2   D6 C6 B5 A5 F#5:2 A5:2
   G5 D6 B5 D6 G6:2 D6:2   E6 C6 G5 C6 E6:2 C6:2   F#6 D6 A5 D6 F#6:2 A6:2  G6:2 D6:2 B5:2 G5:2`,
  [43, 40, 48, 50, 43, 40, 48, 50, 43, 40, 48, 50, 43, 48, 50, 43],
  [[0, 0, 2], [3, 7, 1], [4, 0, 2], [7, 7, 1]],
);

export const TRACKS: Record<TrackId, Track> = { meadow: MEADOW, battle: BATTLE };

/** Which scenes play which tune. Scenes not listed (Boot, Debug) leave the music as it is. */
const SCENE_TRACK: Record<string, TrackId> = {
  Title: 'meadow',
  Board: 'meadow',
  Shop: 'meadow',
  Book: 'meadow',
  Map: 'meadow',
  Settings: 'meadow',
  Fight: 'battle',
};

export function trackForScene(sceneKey: string): TrackId | null {
  return SCENE_TRACK[sceneKey] ?? null;
}

export function stepSeconds(track: Track): number {
  return 60 / track.bpm / 2;
}

/** Seconds for one whole pass of the loop. */
export function loopSeconds(track: Track): number {
  return track.steps * stepSeconds(track);
}

/** Seconds from the start of the loop at which a step begins. */
export function stepTime(track: Track, step: number): number {
  return step * stepSeconds(track);
}

export interface StepEvents {
  lead: NoteEvent | null;
  bass: NoteEvent[];
}

/** What starts on one step of the loop. */
export function eventsAt(track: Track, step: number): StepEvents {
  return {
    lead: track.lead.find((note) => note.step === step) ?? null,
    bass: track.bass.filter((note) => note.step === step),
  };
}
