/** Sound and music. Songs and recorded effects (public/audio), with the synth cues as the stand-in. Nothing plays until the first tap (iPad rule). */
import { createJukebox, type Jukebox } from './jukebox';
import { CUE_GAP, playCue, type Cue } from './sfx';
import { clipRate, clipUrl, EMPTY_MANIFEST, parseManifest, pickTake, sfxClip, takes, wanders, type ClipManifest } from './clips';
import { PLACES, scenePlace, songFiles, worldPlace } from './songs';

export type { Cue } from './sfx';

type AudioCtor = typeof AudioContext;

/** The level of the synth stand-ins. Recordings carry their own gain. */
const FX_LEVEL = 0.22;

export class AudioBus {
  private ctx: AudioContext | null = null;
  private fxGain: GainNode | null = null;
  private clipGain: GainNode | null = null;
  private wanted = 'home';
  private world = 'meadow';
  private readonly lastPlayed = new Map<Cue, number>();
  private readonly lastTake = new Map<Cue, string>();
  private soundOn = true;
  private musicOn = true;
  private manifest: ClipManifest = EMPTY_MANIFEST;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Set<string>();
  /** The music player; it follows the Music switch and the page being hidden. */
  readonly jukebox: Jukebox = createJukebox({ game: 'sprout-and-spark', files: songFiles(baseUrl()), places: PLACES, enabled: () => this.musicOn });
  unlocked = false;

  /** The song list the game asked for. */
  get place(): string {
    return this.wanted;
  }

  /** Apply the stored switches (call once at start, and again whenever one is flipped). */
  setSettings(settings: { sound: boolean; music: boolean }): void {
    this.soundOn = settings.sound;
    this.musicOn = settings.music;
    this.jukebox.refresh();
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
      this.fxGain = this.ctx.createGain();
      this.clipGain = this.ctx.createGain();
      this.fxGain.gain.value = FX_LEVEL;
      this.fxGain.connect(this.ctx.destination);
      this.clipGain.connect(this.ctx.destination);
      this.unlocked = true;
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

  /** A scene was entered: switch to its songs (some scenes leave the music alone). */
  enterScene(sceneKey: string, world?: string): void {
    if (world) this.world = world;
    const place = scenePlace(sceneKey, this.world);
    if (place) this.setPlace(place);
  }

  /** The fight is over and the board is back. */
  leaveFight(): void {
    this.setPlace(worldPlace(this.world));
  }

  private setPlace(place: string): void {
    this.wanted = place;
    this.jukebox.setPlace(place);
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
      if (this.playClip(cue, arg)) return;
      playCue(ctx, this.fxGain, cue, arg);
    } catch {
      // A refused sound must not stop the game.
    }
  }

  /** Play one of the cue's recordings, if one is loaded. */
  private playClip(cue: Cue, arg: number): boolean {
    const ctx = this.ctx;
    const entry = sfxClip(this.manifest, cue);
    if (!ctx || !this.clipGain || !entry) return false;
    const ready = takes(entry).filter((t) => this.buffers.has(t.file));
    const take = pickTake(ready, this.lastTake.get(cue), Math.random());
    if (!take) return false;
    this.lastTake.set(cue, take.file);
    const wander = wanders(cue);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = this.buffers.get(take.file)!;
    src.playbackRate.value = clipRate(cue, arg) * (take.rate ?? 1) * (wander ? 1 + (Math.random() * 2 - 1) * 0.04 : 1);
    gain.gain.value = take.gain * (wander ? 1 + (Math.random() * 2 - 1) * 0.15 : 1);
    src.connect(gain);
    gain.connect(this.clipGain);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    src.start();
    return true;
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
    for (const entry of Object.values(this.manifest.sfx)) if (entry) for (const take of takes(entry)) void this.fetchBuffer(take.file);
  }

  private async fetchBuffer(file: string): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.buffers.has(file) || this.loading.has(file)) return;
    this.loading.add(file);
    try {
      const res = await fetch(clipUrl(baseUrl(), file));
      if (!res.ok) return;
      const data = await res.arrayBuffer();
      this.buffers.set(file, await ctx.decodeAudioData(data));
    } catch {
      // A missing or undecodable clip: the synth keeps playing.
    } finally {
      this.loading.delete(file);
    }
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
  // The effects context wakes first, then the music carries on.
  document.addEventListener('visibilitychange', () => audioBus.onVisibility());
  audioBus.jukebox.listen();
}
