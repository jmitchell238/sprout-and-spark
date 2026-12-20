/** Sound and music. Recorded clips (public/audio) play when they are loaded; the synth cues and tunes are the fallback. Nothing plays until the first tap (iPad rule). */
import { eventsAt, midiToFreq, stepSeconds, trackForScene, TRACKS, type NoteEvent, type Track, type TrackId } from './music';
import { CUE_GAP, playCue, type Cue } from './sfx';
import { chooseSource, clipRate, clipUrl, EMPTY_MANIFEST, musicClip, parseManifest, sfxClip, type ClipManifest } from './clips';

export type { Cue } from './sfx';
export type { TrackId } from './music';

type AudioCtor = typeof AudioContext;

const MUSIC_LEVEL = 0.16;
const FX_LEVEL = 0.22;
const LOOKAHEAD = 0.25;
const TIMER_MS = 50;
const FADE = 0.8;

interface Running {
  id: TrackId;
  track: Track;
  /** Set when a recorded loop is playing instead of the synth tune. */
  source?: AudioBufferSourceNode;
  gain: GainNode;
  step: number;
  next: number;
  timer: ReturnType<typeof setInterval>;
}

export class AudioBus {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private running: Running | null = null;
  private wanted: TrackId | null = null;
  private readonly lastPlayed = new Map<Cue, number>();
  private soundOn = true;
  private musicOn = true;
  private manifest: ClipManifest = EMPTY_MANIFEST;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Set<string>();
  unlocked = false;

  /** The track the game asked for (it sounds only while Music is on and the first tap has happened). */
  get track(): TrackId | null {
    return this.wanted;
  }

  /** The track that is really sounding right now, or null. */
  get playing(): TrackId | null {
    return this.running?.id ?? null;
  }

  /** Apply the stored switches (call once at start, and again whenever one is flipped). */
  setSettings(settings: { sound: boolean; music: boolean }): void {
    this.soundOn = settings.sound;
    this.musicOn = settings.music;
    this.syncMusic();
  }

  /** Call from a tap. iPad Safari only allows sound after a gesture. */
  unlock(): void {
    if (this.unlocked) {
      // iPad Safari can leave the context asleep until a later tap.
      if (this.ctx && this.ctx.state !== 'running' && !isHidden()) void this.ctx.resume();
      return;
    }
    const Ctx = audioCtor();
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
      void this.ctx.resume();
      this.musicGain = this.ctx.createGain();
      this.fxGain = this.ctx.createGain();
      this.musicGain.gain.value = MUSIC_LEVEL;
      this.fxGain.gain.value = FX_LEVEL;
      this.musicGain.connect(this.ctx.destination);
      this.fxGain.connect(this.ctx.destination);
      this.unlocked = true;
      this.syncMusic();
      void this.loadManifest();
    } catch {
      this.ctx = null;
      this.unlocked = false;
    }
  }

  /** Pause when the page is hidden, wake when it is back. */
  onVisibility(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      if (isHidden()) void ctx.suspend();
      else void ctx.resume();
    } catch {
      // ignore
    }
  }

  /** Ask for a track. The same track keeps playing; a different one crossfades in. */
  setTrack(id: TrackId): void {
    if (this.wanted === id) return;
    this.wanted = id;
    this.syncMusic();
  }

  /** A scene was entered: switch to its tune (scenes without one leave the music alone). */
  enterScene(sceneKey: string): void {
    const id = trackForScene(sceneKey);
    if (id) this.setTrack(id);
  }

  /** `arg` is the result level for 'merge' and 'mix', or a pitch bend for 'shoot'. */
  play(cue: Cue, arg = 1): void {
    const ctx = this.ctx;
    if (!this.unlocked || !ctx || !this.fxGain || !this.soundOn) return;
    try {
      const gap = CUE_GAP[cue];
      if (gap) {
        const last = this.lastPlayed.get(cue) ?? -1;
        if (ctx.currentTime - last < gap) return;
        this.lastPlayed.set(cue, ctx.currentTime);
      }
      const entry = sfxClip(this.manifest, cue);
      const buffer = this.buffers.get(`sfx:${cue}`);
      if (entry && chooseSource(entry, !!buffer) === 'clip' && buffer) {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buffer;
        src.playbackRate.value = clipRate(cue, arg);
        gain.gain.value = entry.gain;
        src.connect(gain);
        gain.connect(this.fxGain);
        src.onended = () => {
          src.disconnect();
          gain.disconnect();
        };
        src.start();
        return;
      }
      playCue(ctx, this.fxGain, cue, arg);
    } catch {
      // A refused sound must not stop the game.
    }
  }

  /** Make what is sounding match what was asked for. */
  private syncMusic(): void {
    if (!this.ctx || !this.musicGain) return;
    const want = this.musicOn ? this.wanted : null;
    if (this.running?.id === want) return;
    if (this.running) this.retire(this.running, want === null);
    if (!want) return;
    this.startTrack(want);
  }

  /** Stop a running track: a fade on a switch, at once when music is turned off. */
  private retire(run: Running, immediate: boolean): void {
    clearInterval(run.timer);
    this.running = null;
    const source = run.source;
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    run.gain.gain.cancelScheduledValues(now);
    if (immediate) {
      run.gain.gain.setValueAtTime(0, now);
      stopSource(source);
      run.gain.disconnect();
      return;
    }
    run.gain.gain.setValueAtTime(run.gain.gain.value, now);
    run.gain.gain.linearRampToValueAtTime(0, now + FADE);
    setTimeout(
      () => {
        try {
          stopSource(source);
          run.gain.disconnect();
        } catch {
          // already gone
        }
      },
      (FADE + LOOKAHEAD + 0.3) * 1000,
    );
  }

  private startTrack(id: TrackId): void {
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out) return;
    const track = TRACKS[id];
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const begin = now + 0.05;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, begin + FADE);
    gain.connect(out);
    const run: Running = { id, track, gain, step: 0, next: begin, timer: 0 as unknown as Running['timer'] };
    this.running = run;
    const entry = musicClip(this.manifest, id);
    const buffer = this.buffers.get(`music:${id}`);
    if (entry && chooseSource(entry, !!buffer) === 'clip' && buffer) {
      this.startLoop(run, buffer, entry.gain);
      return;
    }
    run.timer = setInterval(() => this.pump(run), TIMER_MS);
    this.pump(run);
    // The recording may still be loading: take it over when it arrives.
    if (entry) void this.fetchBuffer(`music:${id}`, entry.file).then(() => this.swapToLoop(run));
  }

  private startLoop(run: Running, buffer: AudioBuffer, level: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const source = ctx.createBufferSource();
    const trim = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    trim.gain.value = level;
    source.connect(trim);
    trim.connect(run.gain);
    run.source = source;
    source.start();
  }

  /** The synth tune was started while the recording loaded; switch over once it is ready. */
  private swapToLoop(run: Running): void {
    if (this.running !== run || run.source) return;
    const buffer = this.buffers.get(`music:${run.id}`);
    const entry = musicClip(this.manifest, run.id);
    if (!buffer || !entry) return;
    clearInterval(run.timer);
    // Fade the synth voices out by replacing the gain bus and fading the loop in.
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out) return;
    const old = run.gain;
    const now = ctx.currentTime;
    old.gain.cancelScheduledValues(now);
    old.gain.setValueAtTime(old.gain.value, now);
    old.gain.linearRampToValueAtTime(0, now + FADE);
    setTimeout(() => {
      try {
        old.disconnect();
      } catch {
        // already gone
      }
    }, (FADE + 0.3) * 1000);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE);
    gain.connect(out);
    run.gain = gain;
    this.startLoop(run, buffer, entry.gain);
  }

  /** Fetch manifest.json after the first tap. A missing or broken one leaves the synth in charge. */
  private async loadManifest(): Promise<void> {
    try {
      const res = await fetch(clipUrl(baseUrl(), 'manifest.json'));
      if (!res.ok) return;
      this.manifest = parseManifest(await res.json());
    } catch {
      return;
    }
    for (const [id, entry] of Object.entries(this.manifest.sfx)) if (entry) void this.fetchBuffer(`sfx:${id}`, entry.file);
    const want = this.musicOn ? this.wanted : null;
    if (want) {
      const entry = musicClip(this.manifest, want);
      if (entry) void this.fetchBuffer(`music:${want}`, entry.file).then(() => this.running && this.swapToLoop(this.running));
    }
  }

  private async fetchBuffer(key: string, file: string): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.buffers.has(key) || this.loading.has(key)) return;
    this.loading.add(key);
    try {
      const res = await fetch(clipUrl(baseUrl(), file));
      if (!res.ok) return;
      const data = await res.arrayBuffer();
      this.buffers.set(key, await ctx.decodeAudioData(data));
    } catch {
      // A missing or undecodable clip: the synth keeps playing.
    } finally {
      this.loading.delete(key);
    }
  }

  /** Schedule every step that starts in the next quarter second. */
  private pump(run: Running): void {
    const ctx = this.ctx;
    if (!ctx || this.running !== run) return;
    const stepLen = stepSeconds(run.track);
    while (run.next < ctx.currentTime + LOOKAHEAD) {
      const events = eventsAt(run.track, run.step);
      if (events.lead) this.marimba(run, events.lead, run.next, stepLen);
      for (const bass of events.bass) this.bassNote(run, bass, run.next, stepLen);
      run.step = (run.step + 1) % run.track.steps;
      run.next += stepLen;
    }
  }

  /** A music-box / marimba note: a round sine plus a quick high ring that dies away fast. */
  private marimba(run: Running, note: NoteEvent, at: number, stepLen: number): void {
    const dur = Math.max(0.25, note.len * stepLen * 1.3);
    this.tone(run, 'sine', midiToFreq(note.midi), at, dur, 0.5, 0.008);
    this.tone(run, 'sine', midiToFreq(note.midi) * 4, at, Math.min(dur, 0.18), 0.12, 0.004);
  }

  private bassNote(run: Running, note: NoteEvent, at: number, stepLen: number): void {
    this.tone(run, 'triangle', midiToFreq(note.midi), at, Math.max(0.15, note.len * stepLen * 0.9), 0.3, 0.02);
  }

  private tone(run: Running, type: OscillatorType, freq: number, at: number, dur: number, peak: number, attack: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain);
    gain.connect(run.gain);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }
}

function stopSource(source: AudioBufferSourceNode | undefined): void {
  try {
    source?.stop();
    source?.disconnect();
  } catch {
    // already stopped
  }
}

function baseUrl(): string {
  return (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
}

function isHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden;
}

function audioCtor(): AudioCtor | undefined {
  if (typeof AudioContext !== 'undefined') return AudioContext;
  return (globalThis as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
}

export const audioBus = new AudioBus();

let installed = false;

/** Browser only: unlock on the first tap, and sleep/wake with the page. Safe to call twice; does nothing in Node. */
export function installAudio(settings: { sound: boolean; music: boolean }): void {
  audioBus.setSettings(settings);
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const unlock = (): void => audioBus.unlock();
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('touchend', unlock, true);
  document.addEventListener('visibilitychange', () => audioBus.onVisibility());
}
