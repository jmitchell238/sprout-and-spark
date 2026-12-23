/**
 * How a Mega giant looks, as pure numbers (no Phaser, so it can be tested in plain Node): the badge, the size, which
 * extras he wears, where on his sheet they sit, and the timings of the feeding and of the Mega 8 moment.
 * Feel numbers, not balance.
 */
import { secretSpriteFit } from './entranceTimeline';
import type { MonsterAction } from './anim/monsterDefs';

/** The gold badge number: a new giant (Mega 0) shows his level, then one more for every Mega level. */
export function megaBadge(level: number, mega: number): number {
  return level + mega;
}

const MAX_GROWTH = 0.25;

/** Size factor: 1 at Mega 0 rising in a straight line to 1.25 at the top Mega level. */
export function megaScale(mega: number, max: number): number {
  const m = Number.isFinite(mega) ? Math.min(max, Math.max(0, mega)) : 0;
  return 1 + (MAX_GROWTH * m) / max;
}

/**
 * How to draw a giant's sheet in a cell of side `cell`. The Mega growth is applied after the cell fit's width cap, so
 * every Mega level is strictly bigger than the one below, however wide the giant is.
 */
export function megaFit(cell: number, bodyHeight: number, bodyWidth: number, finale: boolean, mega: number, max: number): { scale: number; feetY: number } {
  const fit = secretSpriteFit(cell, bodyHeight, bodyWidth, finale);
  return { scale: fit.scale * megaScale(mega, max), feetY: fit.feetY };
}

export function megaFeatures(mega: number): { eyes: boolean; crystals: boolean; ground: boolean; crown: boolean } {
  return { eyes: mega >= 2, crystals: mega >= 4, ground: mega >= 6, crown: mega >= 8 };
}

export interface FeedTimeline {
  /** The champion shrinks into the giant's mouth. */
  chompMs: number;
  /** A flash in the giant's colour. */
  flashAt: number;
  /** He roars and the screen shakes. */
  roarAt: number;
  /** The new badge number pops. */
  badgeAt: number;
  endMs: number;
}

export function feedTimeline(): FeedTimeline {
  return { chompMs: 260, flashAt: 280, roarAt: 300, badgeAt: 520, endMs: 1200 };
}

export interface MegaFinaleTimeline {
  darkMs: number;
  /** He appears huge in the middle. */
  appearAt: number;
  /** When each of the eight stars lights. */
  stars: number[];
  /** The crown drops on. */
  crownAt: number;
  roarAt: number;
  /** He starts shrinking to his cell. */
  shrinkAt: number;
  endMs: number;
}

/** The full-screen moment for reaching the top Mega level for the first time. */
export function megaFinaleTimeline(): MegaFinaleTimeline {
  return { darkMs: 350, appearAt: 420, stars: Array.from({ length: 8 }, (_, i) => 850 + i * 200), crownAt: 2450, roarAt: 2750, shrinkAt: 3450, endMs: 3950 };
}

// ---------------------------------------------------------------- where the extras sit

export interface Point {
  x: number;
  y: number;
}

/** Where one eye is in each sheet's standing frame: pixels from the feet, facing right. Read off the sheets by eye. */
export const EYES: Record<string, Point> = {
  thumpadon: { x: 43, y: -230 },
  thumpadon_tidal: { x: 44, y: -194 },
  thumpadon_storm: { x: 41, y: -214 },
  thumpadon_grove: { x: 96, y: -178 },
  thumpadon_mist: { x: 39, y: -267 },
  thumpadon_prism: { x: 32, y: -212 },
  thumpadon_frost: { x: 44, y: -223 },
  thumpadon_crystal: { x: 46, y: -232 },
};

interface Look {
  /** The eye in every frame after the standing one (idle 1..3, stomp 0..3, roar 0..3), as [x, y] from the feet. */
  eye: [number, number][];
  /**
   * The crown (public/assets/ui/crown.png): its width, about the skull's, and in all twelve frames where the middle of its
   * band sits from the eye and how far it tilts with the head (degrees, clockwise). Never over an eye; horns, antlers and
   * crest stay in sight.
   */
  crown: { w: number; at: [number, number, number][] };
  /** The painted eye's colour, and the crystals' for the sparks. */
  eyeColor: number;
  sparkColors: number[];
  /** Crystal pixels the sparks rise from, in all twelve frames (printed by tools/cut-mega-glow.py --sparks). */
  sparks: [number, number][][];
}

const LOOKS: Record<string, Look> = {
  thumpadon: {
    eye: [[38, -245], [41, -241], [45, -217], [37, -228], [33, -259], [59, -139], [45, -229], [64, -124], [62, -126], [81, -169], [43, -200]],
    crown: { w: 44, at: [[-2, -11, 6], [-2, -11, 5], [-2, -10, 6], [-2, -11, 8], [-2, -11, 8], [-1, -11, -8], [-3, -14, 22], [-2, -11, 8], [-3, -15, 22], [-4, -15, 22], [-2, -12, 6], [-2, -11, 8]] },
    eyeColor: 0xffc400,
    sparkColors: [0xffb300],
    sparks: [[[-109, -246], [-106, -238], [-54, -215], [6, -248]], [[-120, -241], [-102, -229], [-42, -222], [45, -260]], [[-127, -251], [-92, -238], [-47, -218], [47, -256]], [[-118, -237], [-103, -226], [-38, -211], [-5, -237]], [[-123, -248], [-101, -240], [-46, -213], [-14, -248]], [[-105, -252], [-78, -251], [-72, -218], [6, -255]], [[-122, -248], [-88, -233], [-20, -205], [3, -203]], [[-118, -246], [-88, -241], [-47, -212], [-3, -247]], [[-124, -234], [-83, -202], [-6, -217], [28, -207]], [[-129, -232], [-35, -198], [-9, -225], [22, -214]], [[-91, -234], [-55, -229], [8, -207], [16, -214]], [[-104, -245], [-83, -245], [-34, -198], [3, -224]]],
  },
  thumpadon_tidal: {
    eye: [[23, -216], [30, -226], [44, -188], [31, -220], [-29, -255], [72, -163], [40, -195], [34, -118], [45, -123], [83, -174], [28, -139]],
    crown: { w: 36, at: [[0, -11, 4], [1, -11, -10], [1, -11, -16], [0, -11, 4], [0, -11, -4], [-5, -10, -30], [-2, -13, 20], [0, -11, 4], [-4, -15, 24], [-4, -15, 24], [0, -12, -4], [-3, -14, 22]] },
    eyeColor: 0xff9100,
    sparkColors: [0x40e0d0],
    sparks: [[[-47, -169], [-37, -176], [-25, -183], [-22, -178]], [[-57, -185], [-46, -191], [-38, -199], [-34, -195]], [[-52, -181], [-46, -188], [-31, -199], [-28, -196]], [[-51, -167], [-36, -171], [-29, -180], [-15, -176]], [[-58, -187], [-44, -193], [-33, -202], [-25, -199]], [[-92, -197], [-85, -212], [-81, -222], [-73, -219]], [[-29, -162], [-18, -168], [-8, -173], [1, -170]], [[-50, -173], [-36, -180], [-27, -187], [-23, -183]], [[-60, -167], [-54, -165], [-33, -166], [14, -171]], [[-62, -169], [-46, -170], [-29, -168], [37, -177]], [[-27, -184], [-17, -184], [-4, -185], [11, -182]], [[-79, -166], [-60, -166], [-38, -171], [-33, -164]]],
  },
  thumpadon_storm: {
    eye: [[32, -228], [42, -225], [49, -206], [40, -218], [-42, -251], [83, -120], [45, -219], [36, -113], [40, -111], [106, -186], [45, -205]],
    crown: { w: 24, at: [[5, -13, 10], [5, -13, 10], [5, -13, 10], [5, -13, 10], [5, -13, 10], [6, -10, -12], [4, -14, 24], [5, -13, 10], [5, -15, 24], [5, -15, 24], [8, -10, -10], [5, -13, 10]] },
    eyeColor: 0xffd600,
    sparkColors: [0xffca28],
    sparks: [[[-164, -168], [-55, -165], [7, -260], [48, -255]], [[-157, -180], [-130, -170], [-12, -269], [29, -264]], [[-149, -208], [-142, -216], [-1, -265], [41, -264]], [[-171, -141], [-48, -164], [5, -250], [41, -247]], [[-163, -158], [-48, -177], [-2, -265], [37, -260]], [[-182, -136], [-151, -130], [-90, -273], [-82, -272]], [[-162, -125], [-15, -137], [49, -182], [90, -168]], [[-164, -168], [-51, -176], [3, -265], [43, -260]], [[-158, -206], [-136, -214], [15, -187], [51, -175]], [[-145, -199], [-143, -206], [4, -182], [51, -175]], [[-125, -190], [-115, -190], [41, -210], [88, -213]], [[-169, -175], [-45, -165], [-3, -251], [38, -247]]],
  },
  thumpadon_grove: {
    eye: [[97, -198], [90, -200], [95, -178], [90, -193], [40, -241], [91, -137], [91, -195], [118, -133], [111, -136], [137, -164], [106, -151]],
    crown: { w: 26, at: [[5, -12, 10], [5, -12, 8], [5, -12, 8], [5, -12, 10], [5, -12, 10], [3, -12, -10], [5, -14, 22], [5, -12, 10], [5, -14, 22], [5, -14, 22], [3, -13, 4], [5, -14, 20]] },
    eyeColor: 0xffab00,
    sparkColors: [0x26d9a0],
    sparks: [[[-36, -151], [-18, -187], [11, -208], [20, -211]], [[-47, -152], [-13, -191], [10, -214], [26, -216]], [[-52, -155], [-20, -194], [3, -213], [15, -213]], [[-48, -151], [-13, -187], [10, -209], [26, -210]], [[-51, -153], [-21, -191], [5, -214], [20, -214]], [[-46, -154], [-41, -194], [-19, -220], [-15, -223]], [[-49, -146], [-13, -178], [16, -193], [31, -195]], [[-46, -151], [-20, -192], [11, -212], [20, -211]], [[-19, -143], [16, -188], [24, -193], [50, -188]], [[-29, -143], [-9, -188], [32, -196], [48, -196]], [[-9, -140], [21, -187], [32, -194], [52, -190]], [[-41, -138], [-7, -187], [6, -194], [33, -192]]],
  },
  thumpadon_mist: {
    eye: [[29, -270], [34, -270], [44, -258], [27, -264], [30, -288], [122, -144], [41, -266], [110, -136], [110, -136], [125, -175], [122, -140]],
    crown: { w: 23, at: [[-4, -7, 8], [-4, -7, 8], [-4, -7, 8], [-4, -7, 12], [-4, -7, 6], [-6, -6, -22], [-3, -9, 34], [-4, -7, 10], [-4, -10, 34], [-4, -10, 34], [-3, -8, 2], [-4, -10, 34]] },
    eyeColor: 0x1de9b6,
    sparkColors: [0x64b5f6],
    sparks: [[[-16, -188], [-12, -193], [-11, -193], [-7, -194]], [[-17, -187], [-16, -193], [-10, -196], [-8, -196]], [[-16, -190], [-13, -194], [-8, -197], [-4, -195]], [[-11, -181], [-8, -187], [-3, -189], [-1, -188]], [[-23, -184], [-18, -190], [-16, -192], [-14, -193]], [[7, -211], [12, -215], [13, -217], [18, -218]], [[29, -137], [33, -141], [38, -140], [43, -135]], [[-16, -189], [-13, -194], [-9, -198], [-8, -196]], [[17, -134], [25, -139], [33, -138], [35, -130]], [[21, -135], [27, -139], [32, -139], [39, -134]], [[23, -132], [29, -134], [36, -134], [39, -129]], [[23, -134], [26, -138], [34, -137], [42, -128]]],
  },
  thumpadon_prism: {
    eye: [[17, -216], [17, -220], [29, -203], [32, -212], [-52, -228], [48, -135], [24, -206], [68, -119], [65, -136], [33, -154], [31, -200]],
    crown: { w: 30, at: [[2, -11, 12], [2, -11, 10], [2, -11, 10], [2, -11, 14], [2, -11, 12], [0, -11, -14], [3, -12, 24], [2, -11, 12], [3, -13, 22], [3, -13, 22], [1, -11, 2], [2, -11, 12]] },
    eyeColor: 0xffd600,
    sparkColors: [0xff5252, 0xffd740, 0x40c4ff, 0xb388ff],
    sparks: [[[-180, -119], [-85, -154], [-54, -185], [40, -251]], [[-116, -116], [-83, -148], [-70, -178], [11, -256]], [[-166, -209], [-89, -158], [-52, -181], [-5, -258]], [[-97, -115], [-81, -147], [-55, -174], [27, -241]], [[-106, -127], [-68, -165], [-48, -194], [28, -247]], [[-123, -134], [-104, -173], [-101, -192], [-68, -258]], [[-99, -115], [-56, -145], [-19, -171], [-9, -181]], [[-96, -115], [-86, -147], [-63, -177], [25, -242]], [[-165, -139], [-36, -151], [-13, -172], [76, -175]], [[-119, -141], [-61, -154], [-2, -177], [85, -194]], [[-147, -114], [-105, -141], [-54, -161], [39, -190]], [[-93, -114], [-85, -147], [-36, -176], [42, -238]]],
  },
  thumpadon_frost: {
    eye: [[37, -234], [44, -240], [46, -223], [19, -238], [-42, -269], [68, -144], [33, -235], [79, -145], [76, -144], [92, -181], [81, -146]],
    crown: { w: 36, at: [[-4, -12, 6], [-4, -12, 6], [-4, -12, 6], [-4, -12, 6], [-4, -12, 6], [-4, -12, -4], [4, -15, 28], [-4, -12, 6], [3, -15, 26], [3, -15, 26], [-2, -13, 2], [3, -15, 26]] },
    eyeColor: 0x4dd0e1,
    sparkColors: [0x80deea],
    sparks: [[[-172, -84], [-67, -120], [-37, -180], [11, -224]], [[-160, -83], [-70, -136], [-41, -192], [-23, -232]], [[-165, -177], [-75, -142], [-48, -198], [-19, -236]], [[-183, -83], [-71, -126], [-44, -181], [9, -224]], [[-164, -67], [-84, -132], [-60, -191], [-37, -235]], [[-163, -53], [-94, -213], [-87, -224], [-69, -245]], [[-117, -77], [-56, -158], [-6, -192], [16, -194]], [[-171, -72], [-70, -133], [-45, -190], [1, -234]], [[-123, -113], [-46, -161], [-4, -191], [20, -193]], [[-127, -109], [-55, -157], [-11, -189], [28, -190]], [[-145, -101], [-42, -162], [-3, -196], [13, -201]], [[-129, -100], [-43, -155], [-4, -186], [18, -190]]],
  },
  thumpadon_crystal: {
    eye: [[29, -239], [31, -243], [45, -232], [32, -249], [-43, -268], [67, -159], [43, -236], [99, -144], [96, -133], [106, -188], [76, -162]],
    crown: { w: 36, at: [[-6, -14, 6], [-6, -14, 6], [-6, -14, 6], [-6, -14, 6], [-6, -14, 6], [-6, -14, -8], [2, -16, 26], [-6, -14, 6], [2, -17, 28], [2, -17, 30], [-6, -14, -6], [2, -17, 26]] },
    eyeColor: 0xb388ff,
    sparkColors: [0xe57bc8, 0xb388ff],
    sparks: [[[-175, -88], [-72, -165], [-36, -206], [11, -240]], [[-166, -109], [-88, -163], [-38, -214], [1, -242]], [[-142, -150], [-62, -165], [-38, -210], [-1, -243]], [[-92, -88], [-74, -166], [-30, -208], [13, -240]], [[-167, -85], [-71, -175], [-34, -222], [4, -253]], [[-117, -64], [-109, -194], [-98, -225], [-78, -255]], [[-96, -91], [-48, -169], [-16, -196], [35, -200]], [[-166, -86], [-69, -167], [-42, -210], [17, -244]], [[-147, -154], [-46, -167], [-16, -195], [23, -193]], [[-135, -155], [-28, -168], [11, -196], [69, -193]], [[-143, -135], [-27, -164], [10, -196], [64, -201]], [[-133, -130], [-45, -163], [-7, -191], [21, -198]]],
  },
};

const ROW: Record<MonsterAction, number> = { idle: 0, stomp: 4, roar: 8 };

export interface MegaPoints {
  eye: Point;
  /** The middle of the crown's band, its width and its tilt in degrees (facing right). */
  crown: Point & { w: number; angle: number };
  sparks: Point[];
  eyeColor: number;
  sparkColors: number[];
}

/** Where everything sits (sheet pixels from the feet, facing right) on one frame of a giant's sheet, or null if unknown. */
export function megaPoints(kind: string, action: MonsterAction, frame: number): MegaPoints | null {
  const look = LOOKS[kind];
  const standing = EYES[kind];
  if (!look || !standing) return null;
  const n = ROW[action] + Math.min(3, Math.max(0, Math.floor(frame) || 0));
  const e = n === 0 ? standing : { x: look.eye[n - 1]![0], y: look.eye[n - 1]![1] };
  const [dx, dy, angle] = look.crown.at[n]!;
  return {
    eye: e,
    crown: { x: e.x + dx, y: e.y + dy, w: look.crown.w, angle },
    sparks: look.sparks[n]!.map(([x, y]) => ({ x, y })),
    eyeColor: look.eyeColor,
    sparkColors: look.sparkColors,
  };
}
