/**
 * The fight. Pure: no Phaser, no DOM, no clock, no Math.random. A fight never changes the board; it returns a
 * result plus a flat list of events the renderer can animate. Randomness (target ties) comes in as `rng`.
 * Model choices here are starters - James to approve.
 */
import { gridForFightLevel, isSecret, type Board } from './board';
import type { FightRules } from './rules';

/** One fight step is half a second; every living fighter hits once per tick. */
export const TICK_SECONDS = 0.5;

export type FightSide = 'player' | 'enemy';

export type FightEvent =
  /** `from` is an index on `side`'s team, `to` an index on the other team. */
  | { type: 'hit'; tick: number; side: FightSide; from: number; to: number; damage: number; strong: boolean }
  | { type: 'down'; tick: number; side: FightSide; index: number };

export interface FightResult {
  result: 'win' | 'tooWeak';
  ticks: number;
  events: FightEvent[];
}

export interface EnemyFighter {
  kind: string;
  level: number;
  power: number;
  /** True for the boss of the team (drawn bigger and crowned). */
  boss: boolean;
}

export interface EnemyTeam {
  boss: boolean;
  enemies: EnemyFighter[];
}

/**
 * Power of one creature. Element: powerPerLevel^(L-1). Hybrid (any kind that is not an element): factor times that.
 * Secret monsters have a flat power, whatever the level.
 */
export function creaturePower(kind: string, level: number, rules: FightRules): number {
  const secret = rules.secret;
  if (secret && isSecret(kind, rules)) return kind === secret.finale.id ? secret.finalePower : secret.power;
  const base = Math.pow(rules.powerPerLevel, level - 1);
  return kind in rules.beats ? base : base * rules.hybridPowerFactor;
}

/** Damage multiplier when `attacker` hits `defender`. Hybrids neither have nor give advantage. */
export function strengthMultiplier(attacker: string, defender: string, rules: FightRules): number {
  return rules.beats[attacker] === defender ? rules.strengthMultiplier : 1;
}

/** How many cells the board has at a fight level. */
function cellsAt(fightLevel: number, rules: FightRules): number {
  return Object.values(gridForFightLevel(rules.grid.start, rules.grid.growth, fightLevel)).reduce((a, b) => a * b, 1);
}

/**
 * A team made for a smaller board, filled up to `size`: the non-boss enemies are cycled through again in order. The boss,
 * if there is one, stays the only one and moves to the middle place of the bigger team.
 */
function fillTeam(team: EnemyFighter[], size: number): EnemyFighter[] {
  const boss = team.find((e) => e.boss);
  const others = team.filter((e) => e !== boss);
  const filled = Array.from({ length: size - (boss ? 1 : 0) }, (_, i) => ({ ...others[i % others.length]! }));
  if (boss) filled.splice(Math.floor(size / 2), 0, boss);
  return filled;
}

/**
 * The enemy team for a fight level (1 and up). Past the hand-made levels the last `repeatLast` repeat, stronger each lap.
 * When the board has grown since the repeated level, the team is filled so there is still one enemy per cell.
 */
export function enemyTeamFor(fightLevel: number, rules: FightRules): EnemyTeam {
  const levels = rules.fight.levels;
  const last = levels.length;
  const { repeatLast, powerBonusPerLevel } = rules.fight.endless;
  let index = Math.max(1, Math.floor(fightLevel)) - 1;
  let bonus = 1;
  if (fightLevel > last) {
    const over = fightLevel - last - 1;
    index = last - repeatLast + (over % repeatLast);
    bonus = 1 + powerBonusPerLevel * (Math.floor(over / repeatLast) + 1);
  }
  const def = levels[index]!;
  // With a per-enemy boss flag the multiplier is for the boss only; without one it applies to everybody.
  const perEnemy = def.enemies.some((e) => e.boss === true);
  const team: EnemyTeam = {
    boss: def.boss,
    enemies: def.enemies.map((e) => {
      const mult = !perEnemy || e.boss === true ? def.powerMultiplier : 1;
      return {
        kind: e.element,
        level: e.level,
        power: creaturePower(e.element, e.level, rules) * mult * bonus,
        boss: e.boss === true || (!perEnemy && def.boss),
      };
    }),
  };
  // `index + 1` is the hand-made level this team was built for.
  const size = cellsAt(fightLevel, rules);
  if (size > cellsAt(index + 1, rules) && size > team.enemies.length) team.enemies = fillTeam(team.enemies, size);
  return team;
}

/** Power of one creature on the board, champion multiplier included. This is exactly what simulateFight gives a player fighter. */
function pieceFightPower(cell: { kind: string; level: number; champion?: boolean }, rules: FightRules): number {
  return creaturePower(cell.kind, cell.level, rules) * (cell.champion ? rules.champion.powerMultiplier : 1);
}

/** The player's whole team strength: the sum of every creature's fight power on the board. */
export function teamStrength(board: Board, rules: FightRules): number {
  let sum = 0;
  for (const cell of board.cells) if (cell) sum += pieceFightPower(cell, rules);
  return sum;
}

/** The enemy team's whole strength for a fight level: the sum of its fighters' power. */
export function enemyStrength(fightLevel: number, rules: FightRules): number {
  let sum = 0;
  for (const e of enemyTeamFor(fightLevel, rules).enemies) sum += e.power;
  return sum;
}

interface Fighter {
  kind: string;
  power: number;
  hp: number;
}

/** Run a fight. The board is only read; it is never changed. */
export function simulateFight(board: Board, fightLevel: number, rng: () => number, rules: FightRules): FightResult {
  const seconds = rules.fight.fightSeconds;
  const players: Fighter[] = [];
  for (const cell of board.cells) {
    if (cell) {
      const power = pieceFightPower(cell, rules);
      players.push({ kind: cell.kind, power, hp: power * seconds });
    }
  }
  if (players.length === 0) return { result: 'tooWeak', ticks: 0, events: [] };

  const enemies: Fighter[] = enemyTeamFor(fightLevel, rules).enemies.map((e) => ({
    kind: e.kind,
    power: e.power,
    hp: e.power * seconds,
  }));

  const maxTicks = Math.round(seconds / TICK_SECONDS);
  const events: FightEvent[] = [];
  const alive = (f: Fighter) => f.hp > 0;
  let ticks = 0;

  while (ticks < maxTicks && players.some(alive) && enemies.some(alive)) {
    ticks++;
    const hits: { side: FightSide; from: number; to: number; damage: number; strong: boolean }[] = [];
    const plan = (side: FightSide, attackers: Fighter[], defenders: Fighter[]) => {
      const targets: number[] = [];
      defenders.forEach((d, i) => {
        if (alive(d)) targets.push(i);
      });
      attackers.forEach((a, from) => {
        if (!alive(a)) return;
        if (isSecret(a.kind, rules)) {
          // The blast: every living enemy is hit, the power shared between them. No target pick, so no rng.
          const damage = (a.power * TICK_SECONDS) / targets.length;
          for (const to of targets) hits.push({ side, from, to, damage, strong: false });
          return;
        }
        const strongTargets = targets.filter((i) => strengthMultiplier(a.kind, defenders[i]!.kind, rules) > 1);
        const pool = strongTargets.length > 0 ? strongTargets : targets;
        const to = pool.length === 1 ? pool[0]! : pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]!;
        const mult = strengthMultiplier(a.kind, defenders[to]!.kind, rules);
        hits.push({ side, from, to, damage: a.power * mult * TICK_SECONDS, strong: mult > 1 });
      });
    };
    // Everyone picks from start-of-tick state; damage is applied after all hits are planned.
    plan('player', players, enemies);
    plan('enemy', enemies, players);
    const wasAlive = new Map<Fighter, boolean>();
    for (const f of [...players, ...enemies]) wasAlive.set(f, alive(f));
    for (const h of hits) {
      const target = (h.side === 'player' ? enemies : players)[h.to]!;
      target.hp -= h.damage;
      events.push({ type: 'hit', tick: ticks, side: h.side, from: h.from, to: h.to, damage: h.damage, strong: h.strong });
    }
    const downs = (side: FightSide, team: Fighter[]) =>
      team.forEach((f, index) => {
        if (wasAlive.get(f) && !alive(f)) events.push({ type: 'down', tick: ticks, side, index });
      });
    downs('enemy', enemies);
    downs('player', players);
  }

  return { result: enemies.some(alive) ? 'tooWeak' : 'win', ticks, events };
}
