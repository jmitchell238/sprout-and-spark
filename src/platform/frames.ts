/** Frame timing for one scene visit: four numbers updated per frame, nothing made until the visit ends. */
export const SLOW_FRAME_MS = 50;
/** A gap this long is the page having been away, not a slow frame. */
const AWAY_MS = 20_000;

export interface FrameSummary {
  frames: number;
  seconds: number;
  fps: number;
  worstMs: number;
  over50: number;
}

export function createFrameStats() {
  let frames = 0;
  let total = 0;
  let worst = 0;
  let slow = 0;
  return {
    add(ms: number): void {
      if (!(ms > 0) || ms >= AWAY_MS) return;
      frames += 1;
      total += ms;
      if (ms > worst) worst = ms;
      if (ms > SLOW_FRAME_MS) slow += 1;
    },
    /** The summary since the last call, then start over. Null when there were no frames. */
    take(): FrameSummary | null {
      if (frames === 0) return null;
      const out = { frames, seconds: Math.round(total / 1000), fps: Math.round((frames * 1000) / total), worstMs: Math.round(worst), over50: slow };
      frames = total = worst = slow = 0;
      return out;
    },
  };
}
