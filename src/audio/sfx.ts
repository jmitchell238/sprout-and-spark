/** Soft synthesized sound effects. Each one is a few short oscillators that stop by themselves. Nothing is loud or scary. */

export type Cue =
  | 'tap'
  | 'drop'
  | 'merge'
  | 'mix'
  | 'champion'
  | 'hatch'
  | 'lucky'
  | 'buy'
  | 'sell'
  | 'nope'
  | 'shoot'
  | 'hit'
  | 'win'
  | 'lose'
  | 'button'
  | 'page'
  | 'stomp'
  | 'roar'
  | 'chomp'
  | 'megaRoar';

interface Voice {
  type: OscillatorType;
  from: number;
  to?: number;
  at: number;
  dur: number;
  peak: number;
  attack?: number;
  /** Seconds into the voice where it starts to fade: it stays at its peak until then. */
  hold?: number;
}

/** Semitones above G4 for creature levels 1 to 10: a happy pentatonic ladder, so every merge sounds nice. */
const LEVEL_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const MERGE_BASE_MIDI = 67;

/** The note a merge makes for the result level (clamped to 1 to 10). It rises with the level. */
export function mergeMidi(level: number): number {
  const index = Math.min(10, Math.max(1, Math.round(level))) - 1;
  return MERGE_BASE_MIDI + LEVEL_STEPS[index]!;
}

export function mergeFreq(level: number): number {
  return 440 * Math.pow(2, (mergeMidi(level) - 69) / 12);
}

/** How much each element bends its shot whoosh (fire, water, earth, air). Unknown elements are neutral. */
const SHOOT_BEND: Record<string, number> = { fire: 1, water: 0.85, earth: 0.7, air: 1.25, ice: 1.15, crystal: 1.3, moon: 1.1, dino: 0.75, star: 1.35, robot: 0.9, candy: 1.2, space: 1.2, sun: 1.05, mars: 0.8, saturn: 0.9 };

export function shootBend(element: string): number {
  return SHOOT_BEND[element] ?? 1;
}

/** Cues that must not stack up (a fight can fire many a second): the least gap in seconds. */
export const CUE_GAP: Partial<Record<Cue, number>> = { shoot: 0.07, hit: 0.07, tap: 0.03, button: 0.05, roar: 1.2, chomp: 0.1, megaRoar: 0.8 };

/**
 * The giant roar for feeding a giant, deeper and longer for each Mega level (1 to 8). Phone and tablet speakers lose
 * everything under about 150 Hz, so the growl itself sits above that: saws and triangles beating against each other, with
 * a low rumble under them for bigger speakers. The peaks add to well under the point where the effects bus would clip.
 */
function megaRoarVoices(mega: number): Voice[] {
  const m = Math.min(8, Math.max(1, Math.round(mega)));
  const t = (m - 1) / 7;
  const dur = 1.6 + t;
  const base = 250 - 80 * t;
  const loud = 0.85 + 0.15 * t;
  const voice = (type: OscillatorType, from: number, to: number, at: number, len: number, peak: number, attack: number, hold: number): Voice => ({
    type,
    from,
    to,
    at,
    dur: len,
    peak: peak * loud,
    attack,
    hold,
  });
  const rattles: Voice[] = [];
  for (let n = 0; n < 9 + m; n++) {
    const at = 0.14 + n * ((dur - 0.55) / (9 + m));
    rattles.push(voice('sawtooth', base * (1.5 + (n % 3) * 0.2), base * (1.1 + (n % 3) * 0.2), at, 0.11, 0.2, 0.015, 0.05));
  }
  return [
    voice('sawtooth', base, base * 0.72, 0, dur, 0.5, 0.12, dur * 0.6),
    voice('sawtooth', base * 1.06, base * 0.77, 0.03, dur - 0.03, 0.42, 0.14, dur * 0.6),
    voice('triangle', base * 2.02, base * 1.38, 0.08, dur - 0.18, 0.4, 0.2, dur * 0.5),
    voice('triangle', base * 2.11, base * 1.47, 0.1, dur - 0.2, 0.3, 0.2, dur * 0.5),
    voice('triangle', base * 0.5, base * 0.34, 0, dur, 0.6, 0.1, dur * 0.65),
    voice('sine', base * 0.33, base * 0.22, 0, dur, 0.55, 0.15, dur * 0.65),
    ...rattles,
  ];
}

/** The voices for a cue. `arg` is the result level for 'merge' and 'mix', the pitch bend for 'shoot', or the Mega level. */
export function cueVoices(cue: Cue, arg = 1): Voice[] {
  switch (cue) {
    case 'chomp':
      // two quick soft snaps: a mouth closing
      return [
        { type: 'triangle', from: 520, to: 180, at: 0, dur: 0.09, peak: 0.55, attack: 0.004 },
        { type: 'sine', from: 260, to: 110, at: 0.11, dur: 0.12, peak: 0.6, attack: 0.004 },
        { type: 'triangle', from: 700, to: 300, at: 0.11, dur: 0.05, peak: 0.2, attack: 0.003 },
      ];
    case 'megaRoar':
      return megaRoarVoices(arg);
    case 'tap':
      return [{ type: 'sine', from: 660, to: 560, at: 0, dur: 0.07, peak: 0.45, attack: 0.005 }];
    case 'drop':
      return [
        { type: 'sine', from: 380, to: 220, at: 0, dur: 0.12, peak: 0.6, attack: 0.008 },
        { type: 'triangle', from: 560, to: 330, at: 0.03, dur: 0.07, peak: 0.2, attack: 0.006 },
      ];
    case 'merge': {
      const f = mergeFreq(arg);
      return [
        { type: 'triangle', from: f, at: 0, dur: 0.28, peak: 0.6, attack: 0.01 },
        { type: 'sine', from: f * 2, at: 0.05, dur: 0.22, peak: 0.25, attack: 0.01 },
        { type: 'sine', from: f * 1.5, at: 0.1, dur: 0.2, peak: 0.2, attack: 0.01 },
      ];
    }
    case 'mix': {
      const f = mergeFreq(arg);
      return [
        { type: 'sine', from: f, at: 0, dur: 0.3, peak: 0.5, attack: 0.01 },
        { type: 'triangle', from: f * 1.5, at: 0.08, dur: 0.3, peak: 0.4, attack: 0.01 },
        { type: 'sine', from: f * 3, at: 0.16, dur: 0.22, peak: 0.18, attack: 0.008 },
        { type: 'sine', from: f * 4, at: 0.22, dur: 0.22, peak: 0.12, attack: 0.008 },
      ];
    }
    case 'champion':
      return [
        ...[523, 659, 784, 1047].map((freq, n) => ({ type: 'triangle' as const, from: freq, at: n * 0.11, dur: 0.3, peak: 0.55, attack: 0.012 })),
        { type: 'sine', from: 1047, at: 0.5, dur: 0.8, peak: 0.5, attack: 0.02 },
        { type: 'sine', from: 1319, at: 0.5, dur: 0.8, peak: 0.35, attack: 0.02 },
        { type: 'sine', from: 1568, at: 0.5, dur: 0.8, peak: 0.25, attack: 0.02 },
      ];
    case 'hatch':
      // a soft crack, then a round pop
      return [
        { type: 'triangle', from: 1400, to: 700, at: 0, dur: 0.04, peak: 0.3, attack: 0.002 },
        { type: 'triangle', from: 1200, to: 600, at: 0.06, dur: 0.04, peak: 0.25, attack: 0.002 },
        { type: 'sine', from: 300, to: 620, at: 0.14, dur: 0.14, peak: 0.6, attack: 0.008 },
      ];
    case 'lucky':
      return [1319, 1568, 1976, 2349].map((freq, n) => ({ type: 'sine' as const, from: freq, at: n * 0.06, dur: 0.3, peak: 0.28, attack: 0.008 }));
    case 'buy':
      // a coin clink: two bright rings
      return [
        { type: 'sine', from: 1760, at: 0, dur: 0.18, peak: 0.4, attack: 0.003 },
        { type: 'triangle', from: 2349, at: 0, dur: 0.12, peak: 0.2, attack: 0.003 },
        { type: 'sine', from: 2349, at: 0.07, dur: 0.24, peak: 0.4, attack: 0.003 },
      ];
    case 'sell':
      // coins tumbling into the pot
      return [0, 0.05, 0.11, 0.17].map((at, n) => ({ type: 'sine' as const, from: 1568 + n * 220, at, dur: 0.14, peak: 0.3, attack: 0.003 }));
    case 'nope':
      return [
        { type: 'sine', from: 240, to: 190, at: 0, dur: 0.16, peak: 0.45, attack: 0.02 },
        { type: 'sine', from: 200, to: 160, at: 0.12, dur: 0.18, peak: 0.35, attack: 0.02 },
      ];
    case 'shoot': {
      const bend = arg > 0 ? arg : 1;
      return [{ type: 'sine', from: 520 * bend, to: 1100 * bend, at: 0, dur: 0.1, peak: 0.3, attack: 0.015 }];
    }
    case 'hit':
      return [{ type: 'sine', from: 170, to: 90, at: 0, dur: 0.1, peak: 0.55, attack: 0.006 }];
    case 'win':
      return [523, 659, 784, 1047, 784, 1047].map((freq, n) => ({ type: 'triangle' as const, from: freq, at: n * 0.14, dur: n === 5 ? 0.8 : 0.26, peak: 0.55, attack: 0.012 }));
    case 'lose':
      // gentle and descending, ending on a warm held note rather than a sad one
      return [659, 587, 523].map((freq, n) => ({ type: 'sine' as const, from: freq, at: n * 0.24, dur: n === 2 ? 0.7 : 0.3, peak: 0.5, attack: 0.03 }));
    case 'button':
      return [
        { type: 'sine', from: 520, to: 700, at: 0, dur: 0.09, peak: 0.45, attack: 0.006 },
        { type: 'triangle', from: 1040, to: 1400, at: 0, dur: 0.05, peak: 0.15, attack: 0.004 },
      ];
    case 'page':
      // a quick papery swish
      return [
        { type: 'triangle', from: 300, to: 900, at: 0, dur: 0.11, peak: 0.2, attack: 0.02 },
        { type: 'sine', from: 700, to: 420, at: 0.1, dur: 0.07, peak: 0.25, attack: 0.008 },
      ];
    case 'stomp':
      // a giant footfall: a deep soft thud with a little ground rumble after it
      return [
        { type: 'sine', from: 120, to: 40, at: 0, dur: 0.3, peak: 0.7, attack: 0.008 },
        { type: 'triangle', from: 180, to: 60, at: 0, dur: 0.16, peak: 0.35, attack: 0.006 },
        { type: 'sine', from: 62, to: 45, at: 0.1, dur: 0.35, peak: 0.3, attack: 0.04 },
      ];
    case 'roar':
      // our own volcano growl: two slightly detuned low swells that beat against each other, with lava bubbles on top
      return [
        { type: 'triangle', from: 92, to: 58, at: 0, dur: 1.4, peak: 0.55, attack: 0.25 },
        { type: 'triangle', from: 101, to: 63, at: 0.05, dur: 1.3, peak: 0.4, attack: 0.25 },
        { type: 'sine', from: 55, to: 42, at: 0, dur: 1.45, peak: 0.5, attack: 0.2 },
        { type: 'triangle', from: 190, to: 115, at: 0.15, dur: 1, peak: 0.22, attack: 0.3 },
        ...[0.12, 0.29, 0.41, 0.58, 0.69, 0.87, 1.02].map((at, n) => ({ type: 'sine' as const, from: 110 + (n % 3) * 25, to: 230 + (n % 3) * 35, at, dur: 0.1, peak: 0.24, attack: 0.02 })),
      ];
  }
}

/** Longest a cue rings, in seconds. */
export function cueLength(cue: Cue, arg = 1): number {
  return Math.max(...cueVoices(cue, arg).map((v) => v.at + v.dur));
}

export function playCue(ctx: AudioContext, out: AudioNode, cue: Cue, arg = 1): void {
  const start = ctx.currentTime;
  for (const voice of cueVoices(cue, arg)) {
    const t0 = start + voice.at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = voice.type;
    osc.frequency.setValueAtTime(voice.from, t0);
    if (voice.to) osc.frequency.exponentialRampToValueAtTime(voice.to, t0 + voice.dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(voice.peak, t0 + (voice.attack ?? 0.01));
    if (voice.hold !== undefined) gain.gain.setValueAtTime(voice.peak, t0 + voice.hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + voice.dur);
    osc.connect(gain);
    gain.connect(out);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + voice.dur + 0.02);
  }
}
