/**
 * Pure timings and sizes for a secret monster's entrance and for how he stands on the board (no Phaser, so it can be
 * tested in plain Node). Feel numbers, not balance.
 */

export interface EntranceTimeline {
  /** The screen is fully dark this long after the start. */
  darkMs: number;
  /** Footsteps in the dark: when each lands and how hard it shakes the camera (a share of the screen size). */
  steps: { at: number; shake: number }[];
  /** Two glowing eyes open. */
  eyesAt: number;
  /** The monster appears large in the middle and stomps. */
  appearAt: number;
  /** He roars and the dark lifts. */
  roarAt: number;
  /** He starts shrinking to his cell. */
  shrinkAt: number;
  /** Everything is over. */
  endMs: number;
}

/** The long one is for the very first Thumpadon; every other secret gets the short one. */
export function entranceTimeline(first: boolean): EntranceTimeline {
  if (first) {
    return {
      darkMs: 600,
      steps: [
        { at: 850, shake: 0.006 },
        { at: 1500, shake: 0.012 },
        { at: 2150, shake: 0.022 },
      ],
      eyesAt: 2500,
      appearAt: 3000,
      roarAt: 3600,
      shrinkAt: 4450,
      endMs: 4950,
    };
  }
  return { darkMs: 300, steps: [{ at: 450, shake: 0.012 }], eyesAt: 650, appearAt: 950, roarAt: 1350, shrinkAt: 2050, endMs: 2400 };
}

/** A secret monster stands this many cells tall (about 1.35x a level 10 creature, which is about one cell). */
const BODY_CELLS = 1.29;
/** The finale is the biggest of them all. */
const FINALE_CELLS = 1.5;
/** Standing, tail included, he is never wider than this many cells. */
const MAX_WIDTH_CELLS = 1.9;
/** His feet, below the middle of the cell (share of a cell). */
const FEET_CELLS = 0.44;

/** How to draw a monster sheet in a cell of side `cell`: the scale, and the feet's height below the cell's center. */
export function secretSpriteFit(cell: number, bodyHeight: number, bodyWidth: number, finale = false): { scale: number; feetY: number } {
  return { scale: Math.min((cell * (finale ? FINALE_CELLS : BODY_CELLS)) / bodyHeight, (cell * MAX_WIDTH_CELLS) / bodyWidth), feetY: cell * FEET_CELLS };
}
