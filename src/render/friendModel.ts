/**
 * What a friend's pictures show (no Phaser, so it can be tested in plain Node): the thing wished for, how it is made,
 * and where things sit on the opened card.
 */
import { eggLevel, type BestLevels } from '../sim/board';
import { enemyTeamFor } from '../sim/fight';
import type { Request } from '../sim/requests';
import type { FightRules } from '../sim/rules';
import type { BookCreature, BookRecipe } from './book';
import { WORLD_H, type Rect } from './feel';

export interface WishPicture {
  type: Request['type'];
  /** The creature shown: the wished one, the boss, or the giant to feed. '' for a plain fight. */
  kind: string;
  level: number;
}

/** The picture of a wish. A boss request shows the boss who is waiting at that fight level. */
export function wishPicture(r: Request, rules: FightRules, giants: boolean): WishPicture {
  // A feed wish names the Mega level wanted; the giant is drawn at his own level.
  if (r.type === 'feed') return { type: r.type, kind: r.kind, level: rules.secret?.level ?? rules.maxLevel };
  if (r.type !== 'boss') return { type: r.type, kind: r.kind, level: r.level };
  const team = enemyTeamFor(r.level, rules, giants);
  const boss = team.enemies.find((e) => e.boss) ?? team.enemies[0]!;
  return { type: 'boss', kind: boss.kind, level: boss.level };
}

/** How to make what is wished, in the book's pictures; null when there is nothing to make. */
export function wishRecipe(r: Request, best: BestLevels, rules: FightRules): BookRecipe | null {
  const max = rules.maxLevel;
  const pair = (left: BookCreature, right: BookCreature = left): BookRecipe => ({ type: 'pair', left: { ...left }, right: { ...right } });
  if (r.type === 'win' || r.type === 'boss') return null;
  if (r.type === 'champion') return pair({ kind: r.kind, level: max });
  if (r.type === 'feed') {
    // The giant and any champion: the first element's stands for that.
    return pair({ kind: r.kind, level: max }, { kind: rules.egg.elements[0]!.id, level: max, champion: true });
  }
  const mix = rules.mixes.find((m) => m.result === r.kind);
  if (mix) return pair({ kind: mix.a, level: Math.max(1, r.level - 1) }, { kind: mix.b, level: Math.max(1, r.level - 1) });
  if (r.level <= eggLevel(r.kind, best, rules, false)) return { type: 'egg' };
  return pair({ kind: r.kind, level: r.level - 1 });
}

export interface FriendCardLayout {
  paper: Rect;
  friend: Rect;
  wish: Rect;
  close: Rect;
  swap: Rect;
  recipe: Rect;
  pips: Rect;
  reward: Rect;
}

export const CARD_W = 940;
export const CARD_H = 1060;

export function friendCardLayout(worldW: number): FriendCardLayout {
  const x = worldW / 2;
  const y = WORLD_H / 2;
  const top = y - CARD_H / 2;
  const left = x - CARD_W / 2;
  const at = (dx: number, dy: number, w: number, h: number): Rect => ({ x: left + dx, y: top + dy, w, h });
  return {
    paper: { x, y, w: CARD_W, h: CARD_H },
    friend: at(175, 330, 220, 220),
    wish: at(560, 280, 380, 380),
    close: at(CARD_W - 85, 85, 120, 120),
    swap: at(CARD_W - 110, CARD_H - 115, 150, 150),
    recipe: at(CARD_W / 2, 630, 640, 190),
    pips: at(CARD_W / 2, 800, 640, 80),
    reward: at(390, CARD_H - 115, 600, 140),
  };
}
