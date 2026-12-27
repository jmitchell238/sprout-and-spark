/**
 * The fight. Pure: no Phaser, no DOM, no clock, no Math.random. A fight never changes the board; it returns a
 * result plus a flat list of events the renderer can animate. Randomness (target ties) comes in as `rng`.
 * Model choices here are starters - James to approve.
 */
import { gridForFightLevel, isSecret, megaOf, type Board } from './board';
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
  /** What the opening stomp took from each enemy, by team index (left out when there was none). */
  stomp?: number[];
}

export interface EnemyFighter {
  kind: string;
  level: number;
  power: number;
  /** True for the boss of the team (drawn bigger and crowned). */
  boss: boolean;
  /** A giant boss's Mega level (left out when 0). */
  mega?: number;
}

export interface EnemyTeam {
  boss: boolean;
  /** Set on a giant boss fight: one wild secret monster, alone. */
  giant?: boolean;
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

/** The hand-made team at `index` (0-based), exactly as data/fights.json has it, on its own board. */
function handMadeTeam(index: number, rules: FightRules): EnemyTeam {
  const def = rules.fight.levels[index]!;
  // With a per-enemy boss flag the multiplier is for the boss only; without one it applies to everybody.
  const perEnemy = def.enemies.some((e) => e.boss === true);
  return {
    boss: def.boss,
    enemies: def.enemies.map((e) => {
      const mult = !perEnemy || e.boss === true ? def.powerMultiplier : 1;
      return {
        kind: e.element,
        level: e.level,
        power: creaturePower(e.element, e.level, rules) * mult,
        boss: e.boss === true || (!perEnemy && def.boss),
      };
    }),
  };
}

function totalPower(enemies: EnemyFighter[]): number {
  let sum = 0;
  for (const e of enemies) sum += e.power;
  return sum;
}

/** From this fight level on, a later world's enemies have all of its extra strength; before it he feels his new power. */
export const GROWN_LEVEL = 20;

/** A normal team's strength at this level from the curve, or null where the hand-made teams stay as they are. */
export function curveTarget(fightLevel: number, rules: FightRules): number | null {
  const points = rules.fight.curve?.points;
  if (!points || fightLevel < points[0]![0]) return null;
  const world = (rules.fight.mercy ?? 1) * (1 + ((rules.fight.enemyStrength ?? 1) - 1) * Math.min(1, fightLevel / GROWN_LEVEL));
  const next = points.findIndex(([level]) => level > fightLevel);
  if (next > 0) {
    const [[l0, p0], [l1, p1]] = [points[next - 1]!, points[next]!];
    // Whole numbers: the last decimals of a power differ between machines, and a fight must be the same on all of them.
    return world * Math.round(p0 * (p1 / p0) ** ((fightLevel - l0) / (l1 - l0)));
  }
  const [[l0, p0], [l1, p1]] = [points[points.length - 2]!, points[points.length - 1]!];
  return world * (p1 + ((p1 - p0) / (l1 - l0)) * (fightLevel - l1));
}

/**
 * The whole strength an enemy team should have past the hand-made levels. The curve decides when there is one; else It starts from the last hand-made level that is
 * not a boss and adds `growthPerLevel` of that for every level after it; a boss level is `bossMultiplier` times that.
 */
function endlessTarget(fightLevel: number, boss: boolean, rules: FightRules): number {
  const onCurve = curveTarget(fightLevel, rules);
  if (onCurve !== null) return boss ? onCurve * rules.fight.curve!.boss : onCurve;
  const { growthPerLevel, bossMultiplier } = rules.fight.endless;
  let anchor = rules.fight.levels.length - 1;
  while (anchor > 0 && rules.fight.levels[anchor]!.boss) anchor--;
  // `anchor + 1` is the anchor's fight level.
  const normal = totalPower(handMadeTeam(anchor, rules).enemies) * (1 + growthPerLevel * (fightLevel - (anchor + 1)));
  return boss ? normal * bossMultiplier : normal;
}

/**
 * The same team at a new total strength. Every level moves by one shared whole step (kept inside 1..maxLevel), the step
 * that brings the total closest to `target`, so the level shown on a creature stays honest; then every power is scaled by
 * one shared factor to hit `target` exactly. A boss keeps its multiple of a normal creature of its level.
 */
function scaleTeam(enemies: EnemyFighter[], target: number, rules: FightRules): EnemyFighter[] {
  const shifted = (step: number): EnemyFighter[] =>
    enemies.map((e) => {
      const level = Math.min(rules.maxLevel, Math.max(1, e.level + step));
      const multiple = e.power / creaturePower(e.kind, e.level, rules);
      return { ...e, level, power: creaturePower(e.kind, level, rules) * multiple };
    });
  let best = enemies;
  for (let step = 1 - rules.maxLevel; step < rules.maxLevel; step++) {
    const team = shifted(step);
    if (Math.abs(totalPower(team) - target) < Math.abs(totalPower(best) - target)) best = team;
  }
  const factor = target / totalPower(best);
  return best.map((e) => ({ ...e, power: e.power * factor }));
}

/** True once a player has found the unlock form (`found` holds "kind:level" keys). Giant bosses come only then. */
export function giantsUnlocked(found: Iterable<string>, rules: FightRules): boolean {
  const secret = rules.secret;
  if (!secret) return false;
  const key = `${secret.unlock}:${secret.level}`;
  for (const k of found) if (k === key) return true;
  return false;
}

/** True when this fight level is a giant boss's (for a player who has unlocked them). */
export function isGiantBossLevel(fightLevel: number, rules: FightRules): boolean {
  const bosses = rules.secret?.bosses;
  return bosses !== undefined && fightLevel >= bosses.from && fightLevel % bosses.every === 0;
}

/** The first giant boss level after `fightLevel`. */
export function nextGiantBossLevel(fightLevel: number, rules: FightRules): number {
  const { every, from } = rules.secret!.bosses;
  return Math.ceil(Math.max(from, Math.floor(fightLevel) + 1) / every) * every;
}

/** Whose turn it is on a giant boss level: the forms in data order, then the finale, and around again. */
export function giantBossKind(fightLevel: number, rules: FightRules): string {
  const { forms, finale, bosses } = rules.secret!;
  const turns = [...forms.map((f) => f.id), finale.id];
  const first = Math.ceil(bosses.from / bosses.every);
  return turns[(Math.floor(fightLevel / bosses.every) - first) % turns.length]!;
}

/**
 * One wild giant alone: `strength` times a normal level's power. His Mega level is the one that power is worth, so the
 * number on his badge is honest.
 */
function giantBossTeam(level: number, rules: FightRules): EnemyTeam {
  const secret = rules.secret!;
  const kind = giantBossKind(level, rules);
  const power = endlessTarget(level, false, rules) * secret.bosses.strength;
  const worth = Math.round((power / creaturePower(kind, secret.level, rules) - 1) / secret.mega.powerPerLevel);
  const mega = Math.min(secret.mega.max, Math.max(0, worth));
  return { boss: true, giant: true, enemies: [{ kind, level: secret.level, power, boss: true, ...(mega > 0 ? { mega } : {}) }] };
}

/**
 * The enemy team for a fight level (1 and up). Past the hand-made levels the last `repeatLast` teams repeat, each filled
 * to one enemy per cell of the board and then set to that level's strength.
 *
 * `giants` says the player has unlocked giant bosses (`giantsUnlocked`); then their levels are one wild giant instead.
 * Everything about one fight must pass the same value.
 */
export function enemyTeamFor(fightLevel: number, rules: FightRules, giants = false): EnemyTeam {
  const last = rules.fight.levels.length;
  const { repeatLast } = rules.fight.endless;
  const level = Math.max(1, Math.floor(fightLevel));
  if (giants && isGiantBossLevel(level, rules)) return giantBossTeam(level, rules);
  const index = level <= last ? level - 1 : last - repeatLast + ((level - last - 1) % repeatLast);
  const team = handMadeTeam(index, rules);
  // `index + 1` is the hand-made level this team was built for.
  const size = cellsAt(level, rules);
  if (size > cellsAt(index + 1, rules) && size > team.enemies.length) team.enemies = fillTeam(team.enemies, size);
  if (level > last || curveTarget(level, rules) !== null) team.enemies = scaleTeam(team.enemies, endlessTarget(level, team.boss, rules), rules);
  return team;
}

/**
 * Power of one creature on the board, champion multiplier, a giant's Mega levels and this world's strength included. This is exactly what
 * simulateFight gives a player fighter.
 */
export function pieceFightPower(cell: { kind: string; level: number; champion?: boolean; mega?: number }, rules: FightRules): number {
  const power = rules.playerStrength * creaturePower(cell.kind, cell.level, rules) * (cell.champion ? rules.champion.powerMultiplier : 1);
  const secret = rules.secret;
  if (!secret || !isSecret(cell.kind, rules)) return power;
  return power * (1 + secret.mega.powerPerLevel * Math.min(secret.mega.max, megaOf(cell)));
}

/** The player's whole team strength: the sum of every creature's fight power on the board. */
export function teamStrength(board: Board, rules: FightRules): number {
  let sum = 0;
  for (const cell of board.cells) if (cell) sum += pieceFightPower(cell, rules);
  return sum;
}

/** The enemy team's whole strength for a fight level: the sum of its fighters' power. */
export function enemyStrength(fightLevel: number, rules: FightRules, giants = false): number {
  return totalPower(enemyTeamFor(fightLevel, rules, giants).enemies);
}

interface Fighter {
  kind: string;
  power: number;
  hp: number;
}

/**
 * Run a fight. The board is only read; it is never changed. `stomp` is the share of its full health every enemy loses
 * before the first tick (Baby Cosmodon); it uses no rng.
 */
export function simulateFight(board: Board, fightLevel: number, rng: () => number, rules: FightRules, giants = false, stomp = 0): FightResult {
  const seconds = rules.fight.fightSeconds;
  const players: Fighter[] = [];
  for (const cell of board.cells) {
    if (cell) {
      const power = pieceFightPower(cell, rules);
      players.push({ kind: cell.kind, power, hp: power * seconds });
    }
  }
  if (players.length === 0) return { result: 'tooWeak', ticks: 0, events: [] };

  const enemies: Fighter[] = enemyTeamFor(fightLevel, rules, giants).enemies.map((e) => ({
    kind: e.kind,
    power: e.power,
    hp: e.power * seconds,
  }));

  const stomped = stomp > 0 ? enemies.map((e) => e.power * seconds * stomp) : null;
  stomped?.forEach((damage, i) => (enemies[i]!.hp -= damage));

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

  return { result: enemies.some(alive) ? 'tooWeak' : 'win', ticks, events, ...(stomped ? { stomp: stomped } : {}) };
}
