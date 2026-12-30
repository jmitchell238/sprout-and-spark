import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const shape = z.enum(['circle', 'triangle', 'square', 'diamond', 'star', 'hexagon']);

export const ElementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: hexColor,
  shape,
  /** The element this one is strong against. */
  beats: z.string().min(1),
});

export const ElementsFileSchema = z.object({
  maxLevel: z.number().int().min(2),
  powerPerLevel: z.number().positive(),
  strengthMultiplier: z.number().positive(),
  elements: z.array(ElementSchema).min(2),
});

export const CreatureSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** An element id, or 'hybrid'. */
  element: z.string().min(1),
  level: z.number().int().min(1),
  power: z.number().positive(),
  color: hexColor,
  shape,
  parents: z.tuple([z.string(), z.string()]).optional(),
});

export const CreaturesFileSchema = z.object({
  creatures: z.array(CreatureSchema).min(1),
  hybrids: z.array(CreatureSchema),
});

export const MixesFileSchema = z.object({
  mixes: z.array(z.object({ a: z.string(), b: z.string(), result: z.string() })).min(1),
});

export const EggsFileSchema = z.object({
  levelBelowBest: z.number().int().min(0),
  minLevel: z.number().int().min(1),
  luckyChance: z.number().min(0).max(1),
  luckyLevelBonus: z.number().int().min(0),
  /** A plain egg never hatches above this level (a world's own `eggs.topLevel` replaces it). */
  topLevel: z.number().int().min(1),
  elementWeights: z.record(z.string(), z.number().min(0)),
});

export const BoardFileSchema = z.object({
  /** Champions: two identical top-level creatures merge into one that stays on the board. */
  champion: z.object({ powerMultiplier: z.number().positive() }),
  start: z.object({ cols: z.number().int().min(2), rows: z.number().int().min(2) }),
  growth: z.array(z.object({ atFightLevel: z.number().int().min(1), cols: z.number().int().min(2), rows: z.number().int().min(2) })),
});

export const FightsFileSchema = z.object({
  fightSeconds: z.number().positive(),
  /** Past the hand-made fights. Both numbers keep the climb: each level beats the last, each boss beats its neighbours. */
  endless: z.object({
    repeatLast: z.number().int().min(1),
    growthPerLevel: z.number().positive().finite(),
    bossMultiplier: z.number().gt(1).finite(),
  }),
  fights: z.array(
    z.object({
      level: z.number().int().min(1),
      boss: z.boolean(),
      powerMultiplier: z.number().positive(),
      enemies: z.array(z.object({ element: z.string(), level: z.number().int().min(1), boss: z.boolean().optional() })).min(1),
    }),
  ),
});

export const CoinsFileSchema = z.object({
  fightWin: z.object({ base: z.number().min(0), perFightLevel: z.number().min(0) }),
  /** A boss fight pays this many times the normal win amount. */
  bossMultiplier: z.number().min(1),
  fightLoss: z.number().min(0),
  sell: z.object({ perLevelSquared: z.number().min(0), mixMultiplier: z.number().min(0), champion: z.number().min(0) }),
});

export const ShopFileSchema = z.object({
  /** A found creature costs this many times its sell price. */
  creatureMultiplier: z.number().min(0),
});

/** The hidden giant monsters (data/secret.json). */
export const SecretFileSchema = z.object({
  /** The level every secret monster has. */
  level: z.number().int().min(1),
  /** The form that must be found before the other forms and the finale can be made. */
  unlock: z.string().min(1),
  power: z.number().positive(),
  finalePower: z.number().positive(),
  sell: z.number().min(0),
  finaleSell: z.number().min(0),
  /** `a` and `b` are the kinds of the two champions that make the form. */
  forms: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), a: z.string().min(1), b: z.string().min(1), color: hexColor })).min(1),
  /** Made from any two different forms. */
  finale: z.object({ id: z.string().min(1), name: z.string().min(1), color: hexColor }),
  /** A giant gains a Mega level for each champion it eats: the most it can have, and the fight power each one adds. */
  mega: z.object({ max: z.number().int().min(1).max(20), powerPerLevel: z.number().positive().finite() }),
  /**
   * Giant bosses: a wild giant alone on every fight level from `from` up that is a multiple of `every`, with `strength`
   * times the power of a normal level there; beating him pays `coins` times a normal boss win.
   */
  bosses: z.object({ every: z.number().int().min(1), from: z.number().int().min(1), strength: z.number().positive().finite(), coins: z.number().int().min(1) }),
});

/** The worlds (data/worlds.json), in order. World 1 is the first. */
export const WorldsFileSchema = z.object({
  worlds: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        elements: z.array(z.string().min(1)).length(4),
        /** Changes to the strength wheel here: element id -> what it beats in this world. */
        beats: z.record(z.string(), z.string()),
        /** This world's own unlock giant, or null for none yet. */
        unlockGiant: z.string().min(1).nullable(),
        /** Screen name -> background picture used there instead. */
        backgrounds: z.record(z.string(), z.string()),
        /** UI piece name -> the piece used here instead (public/assets/ui). */
        ui: z.record(z.string(), z.string()),
        /** The color that shows between the board's tiles. */
        backing: hexColor,
        /** The color of the dots still to walk on the map (left out: tan). */
        path: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        /** Every creature of the player's fights this many times harder here (the reward of the Big Hatch). */
        strength: z.number().min(1).finite(),
        /** Enemy teams are this many times stronger here from fight level 20 on, and grow into it before that. */
        enemies: z.number().min(1).finite(),
        /** The first board here, or null for data/board.json's. */
        start: z.object({ cols: z.number().int().min(1), rows: z.number().int().min(1) }).nullable(),
        /** How far under his best the eggs hatch here, or null for data/eggs.json's. */
        levelBelowBest: z.number().int().min(0).nullable(),
        /** Eggs that vary, high ones rare (see `EggMix` in src/sim/board.ts), or null: always the best level they can. */
        eggs: z
          .object({
            topLevel: z.number().int().min(1),
            spread: z.number().int().min(1),
            rarer: z.number().positive().max(1),
            helper: z.number().min(0).max(1),
            matches: z.boolean().optional(),
          })
          .nullable(),
        /** The strength curve (data/fightcurve.json) times this here, after its first two points. */
        curve: z.number().positive().finite(),
      }),
    )
    .min(1),
});

/** How strong enemy teams are (data/fightcurve.json). */
export const FightCurveFileSchema = z.object({
  boss: z.number().min(1).finite(),
  easierPerLoss: z.number().min(0).max(0.5),
  easiest: z.number().min(0.05).max(1),
  points: z
    .array(z.tuple([z.number().int().min(1), z.number().positive().finite()]))
    .min(2)
    .refine((p) => p.every(([level, power], i) => i === 0 || (level > p[i - 1]![0] && power >= p[i - 1]![1])), 'levels must rise and strength must never fall'),
});

/** The Big Hatch (data/hatch.json). */
export const HatchFileSchema = z.object({ eggAbove: z.number().int().min(1), buddyCoins: z.number().min(0).max(2), buddyWishEggs: z.number().int().min(0).max(5), buddyStomp: z.number().min(0).max(0.5), buddyLuck: z.number().min(0).max(0.5), buddySale: z.number().min(0).max(0.5), buddySell: z.number().min(1).max(3), buddyEvery: z.number().int().min(1).max(20), buddyBoss: z.number().min(1).max(3) });

/** Friends ask (data/requests.json): when the friends arrive, what they ask for and what they pay. */
const tierReward = { winCoins: z.number().int().min(0), luckyEggs: z.number().int().min(0).max(10) };
export const RequestsFileSchema = z.object({
  merges: z.array(z.number().int().min(1).max(9)).length(3),
  easy: z.object({ ...tierReward, levelsAboveEgg: z.number().int().min(0).max(3), wins: z.number().int().min(1).max(10) }),
  medium: z.object({ ...tierReward, levelsAboveBest: z.number().int().min(0).max(3), wins: z.number().int().min(1).max(10) }),
  big: z.object({ ...tierReward, championFrom: z.number().int().min(1), topWithin: z.number().int().min(0) }),
});

/** Names and storybook texts for the book, by picture key (data/journal.json). */
export const JournalFileSchema = z.object({
  entries: z.record(z.string(), z.object({ name: z.string().trim().min(1), text: z.string().trim().min(1).max(120) })),
});

export type ElementDef = z.infer<typeof ElementSchema>;
export type Creature = z.infer<typeof CreatureSchema>;
export type ElementsFile = z.infer<typeof ElementsFileSchema>;
export type CreaturesFile = z.infer<typeof CreaturesFileSchema>;
export type MixesFile = z.infer<typeof MixesFileSchema>;
export type EggsFile = z.infer<typeof EggsFileSchema>;
export type BoardFile = z.infer<typeof BoardFileSchema>;
export type CoinsFile = z.infer<typeof CoinsFileSchema>;
export type ShopFile = z.infer<typeof ShopFileSchema>;
export type FightsFile = z.infer<typeof FightsFileSchema>;
export type SecretFile = z.infer<typeof SecretFileSchema>;
export type JournalFile = z.infer<typeof JournalFileSchema>;
export type RequestsFile = z.infer<typeof RequestsFileSchema>;
export type FightCurveFile = z.infer<typeof FightCurveFileSchema>;
export type HatchFile = z.infer<typeof HatchFileSchema>;

export type WorldDef = z.infer<typeof WorldsFileSchema>['worlds'][number];

/** The files whose content differs by world, with everything of every world in them. */
export interface FullContent {
  elements: ElementsFile;
  creatures: CreaturesFile;
  mixes: MixesFile;
  eggs: EggsFile;
  fights: FightsFile;
  secret: SecretFile;
  board: BoardFile;
}

/**
 * The game as one world sees it (see worlds.ts): `elements`, `creatures`, `mixes`, `eggs`, `fights` and `secret` hold
 * only what that world has. `full` holds everything.
 */
export interface GameData {
  worlds: WorldDef[];
  /** Which world this view is (1 and up). */
  world: number;
  full: FullContent;
  hatch: HatchFile;
  curve: FightCurveFile;
  elements: ElementsFile;
  creatures: CreaturesFile;
  mixes: MixesFile;
  eggs: EggsFile;
  board: BoardFile;
  fights: FightsFile;
  coins: CoinsFile;
  shop: ShopFile;
  secret: SecretFile;
  journal: JournalFile;
  requests: RequestsFile;
}
