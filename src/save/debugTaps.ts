/** Five taps on the version tag within this many milliseconds open the grown-up debug menu. */
export const TAP_WINDOW_MS = 2000;
export const TAPS_NEEDED = 5;
/** The reset button must be held this long before it does anything. */
export const HOLD_MS = 1500;

export interface TapRun {
  /** Times of the recent taps (only the ones still inside the window are kept). */
  times: number[];
}

export function emptyRun(): TapRun {
  return { times: [] };
}

/** The run after one more tap at time `now`, and whether that tap opens the menu (it then starts over). */
export function nextTap(run: TapRun, now: number): { run: TapRun; open: boolean } {
  const times = [...run.times.filter((t) => now - t <= TAP_WINDOW_MS && t <= now), now];
  if (times.length >= TAPS_NEEDED) return { run: emptyRun(), open: true };
  return { run: { times }, open: false };
}

/** How far a hold has got, 0..1 (1 means the hold is long enough). A hold that has not started is 0. */
export function holdProgress(startedAt: number | null, now: number, holdMs = HOLD_MS): number {
  if (startedAt === null) return 0;
  return Math.max(0, Math.min(1, (now - startedAt) / holdMs));
}

/** Holding the version tag this long opens the grown-up screen. */
export const PARENT_HOLD_MS = 3000;
/** A press no longer than this counts as one of the five taps; a longer one is a hold that was given up. */
export const TAP_MAX_MS = 600;

export function releaseIsTap(startedAt: number | null, now: number): boolean {
  return startedAt !== null && now - startedAt <= TAP_MAX_MS;
}
