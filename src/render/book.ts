/**
 * Pure model and layout of the collection book (no Phaser, so it can be tested in plain Node).
 * Six pages: one per element (levels 1..max), then two mix pages (3 mixes each, one row per mix, 4 growth stages).
 */
import type { GameData } from '../data/schema';
import type { Rect } from './feel';

export interface BookCreature {
  kind: string;
  level: number;
  /** A recipe parent that must be a champion (drawn with its crown). */
  champion?: true;
}

/** How a slot's creature is made, as pictures only: from an egg, or by merging/mixing two creatures. */
export type BookRecipe = { type: 'egg' } | { type: 'pair'; left: BookCreature; right: BookCreature };

export interface BookSlot {
  /** The creature shown in the slot. A mix stage slot shows the lowest level of its range so the right stage picture is drawn. */
  kind: string;
  level: number;
  /** A mix stage slot (found when any level in `levels` was made). */
  hybrid: boolean;
  /** Levels this slot stands for, inclusive: [level, level] for an element, a stage's range for a mix. */
  levels: [number, number];
  /** Growth stage 1..4 for a mix slot, 0 for an element slot. */
  stage: number;
  /** True when a graduation can earn this slot a champion badge: level 10 of an element, or stage 4 of a mix. */
  top: boolean;
  recipe: BookRecipe;
  /** A secret monster: no level number is shown. */
  secret?: true;
}

export interface BookPage {
  id: string;
  /** The creature drawn on this page's tab. */
  tab: BookCreature;
  cols: number;
  rows: number;
  /** A mix page: each row is one mix (recipe at the left, then its stage slots). */
  mixRows: boolean;
  slots: BookSlot[];
}

/** Level ranges of the four mix growth stages (see hybridStage in artKey.ts). */
export const MIX_STAGE_RANGES: ReadonlyArray<[number, number]> = [
  [1, 3],
  [4, 6],
  [7, 9],
  [10, 10],
];
export const MIXES_PER_PAGE = 3;

/** The secret monsters' page: the five forms and the finale, each with its two parents. */
function secretPage(data: GameData): BookPage {
  const { level, forms, finale } = data.secret;
  const slot = (kind: string, left: BookCreature, right: BookCreature): BookSlot => ({
    kind,
    level,
    hybrid: false,
    levels: [level, level],
    stage: 0,
    top: false,
    secret: true,
    recipe: { type: 'pair', left, right },
  });
  const champion = (kind: string): BookCreature => ({ kind, level: data.elements.maxLevel, champion: true });
  // The finale takes any two different forms; the first two stand for that.
  const [a, b] = [{ kind: forms[0]!.id, level }, { kind: forms[1]!.id, level }];
  return {
    id: 'secret',
    tab: { kind: forms.some((f) => f.id === data.secret.unlock) ? data.secret.unlock : forms[0]!.id, level },
    cols: 3,
    rows: 2,
    mixRows: false,
    slots: [...forms.map((f) => slot(f.id, champion(f.a), champion(f.b))), slot(finale.id, a, b)],
  };
}

/**
 * The pages in order: each element in data order (fire, water, earth, air), then the mixes, 3 per page, 4 stages each.
 * The secret page comes last, and only once `found` holds the unlock form.
 */
export function bookPages(data: GameData, found?: ReadonlySet<string>): BookPage[] {
  const max = data.elements.maxLevel;
  const pages: BookPage[] = data.elements.elements.map((e) => ({
    id: e.id,
    tab: { kind: e.id, level: 1 },
    cols: 5,
    rows: 2,
    mixRows: false,
    slots: Array.from({ length: max }, (_, i): BookSlot => {
      const level = i + 1;
      return {
        kind: e.id,
        level,
        hybrid: false,
        levels: [level, level],
        stage: 0,
        top: level === max,
        recipe: level === 1 ? { type: 'egg' } : { type: 'pair', left: { kind: e.id, level: level - 1 }, right: { kind: e.id, level: level - 1 } },
      };
    }),
  }));
  const mixes = data.mixes.mixes;
  for (let start = 0, n = 1; start < mixes.length; start += MIXES_PER_PAGE, n++) {
    const group = mixes.slice(start, start + MIXES_PER_PAGE);
    const slots: BookSlot[] = [];
    for (const m of group) {
      MIX_STAGE_RANGES.forEach(([lo, hi], si) => {
        const prev: BookCreature = { kind: m.result, level: si > 0 ? MIX_STAGE_RANGES[si - 1]![0] : 1 };
        slots.push({
          kind: m.result,
          level: lo,
          hybrid: true,
          levels: [lo, hi],
          stage: si + 1,
          top: si === MIX_STAGE_RANGES.length - 1,
          recipe: si === 0 ? { type: 'pair', left: { kind: m.a, level: 1 }, right: { kind: m.b, level: 1 } } : { type: 'pair', left: prev, right: { ...prev } },
        });
      });
    }
    pages.push({
      id: `mix${n}`,
      tab: { kind: group[0]?.result ?? 'steam', level: 1 },
      cols: MIX_STAGE_RANGES.length,
      rows: group.length,
      mixRows: true,
      slots,
    });
  }
  if (found?.has(`${data.secret.unlock}:${data.secret.level}`)) pages.push(secretPage(data));
  return pages;
}

/** The world the book's flip button turns to from `shown`, or null (no button) while only one world is reached. */
export function nextBookWorld(shown: number, reached: number): number | null {
  return reached > 1 ? (shown % reached) + 1 : null;
}

/** True when the creature in this slot has been made (any level in its range). `found` holds "kind:level" keys. */
export function slotFound(slot: BookSlot, found: ReadonlySet<string>): boolean {
  for (let lv = slot.levels[0]; lv <= slot.levels[1]; lv++) if (found.has(`${slot.kind}:${lv}`)) return true;
  return false;
}

/** True when this slot shows the gold champion badge: its kind graduated and the slot is a top slot (element level 10 or mix stage 4). */
export function slotChampion(slot: BookSlot, champions: ReadonlySet<string> | readonly string[]): boolean {
  if (!slot.top) return false;
  return Array.isArray(champions) ? champions.includes(slot.kind) : (champions as ReadonlySet<string>).has(slot.kind);
}

export function pageProgress(page: BookPage, found: ReadonlySet<string>): { found: number; total: number } {
  return { found: page.slots.filter((s) => slotFound(s, found)).length, total: page.slots.length };
}

// ---------------------------------------------------------------- layout

export const BOOK_BUTTON = 130;
export const BOOK_TAB_SPACING = 170;
const TOP_Y = 90;
/** The flip button's middle, right of the back button's: far enough that a small finger does not hit the wrong one. */
const FLIP_OFFSET = 165;
const GRID_TOP = 210;
const GRID_BOTTOM = 1130;
const MARGIN = 60;
const ARROW_W = 36;
const ARROW_H = 26;
const ARROW_GAP = 6;
const ICON_MAX = 80;
const STAR_ROW_H = 32;
const STAR_ROW_W = 300;
/** The biggest a name under a picture gets; the size used is what fits the longest name of that page kind. */
export const NAME_MAX = 56;
/** Art side and name strip height per page kind: element pages need two name lines, the giants only one. */
const ELEMENT_ART = 196;
const ELEMENT_NAME_H = 104;
const SECRET_ART = 204;
const SECRET_NAME_H = 68;
const MIX_ART = 196;
const MIX_NAME_H = 102;
const MIX_NAME_GAP = 2;

export interface BookSlotLayout {
  /** The creature picture; a tap target. */
  art: Rect;
  /** The character's name (or "???") under the picture; also a tap target. */
  name: Rect;
  /** A small arrow between the recipe and the picture (element pages only). */
  arrow?: Rect;
  /** The row of recipe pictures (two icons and a plus, or one egg) (element pages only). */
  recipe?: Rect;
  /** The row of Mega stars under a secret monster (secret page only). */
  stars?: Rect;
}

export interface BookLayout {
  back: Rect;
  /** The button to another world's pages, when there is one. */
  flip?: Rect;
  tabs: Rect[];
  /** Star and "found/total" for the current page, top-right. */
  progress: Rect;
  slots: BookSlotLayout[];
  /** Mix pages: per row, the recipe pictures and the arrow after them. Empty on element pages. */
  rowRecipes: Rect[];
  rowArrows: Rect[];
  /** Side of one recipe picture, and the width of the plus sign between two. */
  icon: number;
  plus: number;
  /** Gap between the two recipe pictures and the plus. */
  iconGap: number;
}

/** Everything's place for a world `worldW` wide (1200 high), a page with `tabCount` tabs and `slotCount` slots in `cols` x `rows`. */
export function bookLayout(worldW: number, tabCount: number, slotCount: number, cols: number, rows: number, mixRows = false, starRow = false, flipper = false): BookLayout {
  const back: Rect = { x: 85, y: 80, w: BOOK_BUTTON, h: BOOK_BUTTON };
  const progress: Rect = { x: worldW - MARGIN - 110, y: TOP_Y, w: 220, h: 100 };
  // Tabs close up when one more page would run them into the back button or the star count.
  const flip: Rect | undefined = flipper ? { x: back.x + FLIP_OFFSET, y: TOP_Y, w: BOOK_BUTTON, h: BOOK_BUTTON } : undefined;
  const leftEnd = flip ?? back;
  const half = Math.min(worldW / 2 - (leftEnd.x + leftEnd.w / 2), progress.x - progress.w / 2 - worldW / 2);
  const spacing = Math.min(BOOK_TAB_SPACING, Math.floor(((half - BOOK_BUTTON / 2 - 1) * 2) / Math.max(1, tabCount - 1)));
  const tabs: Rect[] = Array.from({ length: tabCount }, (_, i) => ({
    x: worldW / 2 + (i - (tabCount - 1) / 2) * spacing,
    y: TOP_Y,
    w: BOOK_BUTTON,
    h: BOOK_BUTTON,
  }));
  if (mixRows) return { ...mixLayout(worldW, back, tabs, progress, slotCount, cols, rows), ...(flip ? { flip } : {}) };
  const cellW = Math.min(cols >= 5 ? 300 : 400, (worldW - 2 * MARGIN) / cols);
  const cellH = (GRID_BOTTOM - GRID_TOP) / rows;
  const icon = Math.floor(Math.min(ICON_MAX, cellW * 0.3));
  const plus = Math.round(icon * 0.5);
  const iconGap = 8;
  const art = Math.floor(Math.min(cellW * 0.74, starRow ? SECRET_ART : ELEMENT_ART));
  const nameH = starRow ? SECRET_NAME_H : ELEMENT_NAME_H;
  const starH = starRow ? STAR_ROW_H + ARROW_GAP : 0;
  /** From the top of the picture to the top of whatever follows the name. */
  const head = art + ARROW_GAP + nameH + ARROW_GAP;
  const contentH = head + starH + ARROW_H + ARROW_GAP + icon;
  const left = (worldW - cellW * cols) / 2;
  const slots: BookSlotLayout[] = [];
  for (let i = 0; i < slotCount; i++) {
    const cx = left + (i % cols) * cellW + cellW / 2;
    const top = GRID_TOP + Math.floor(i / cols) * cellH + (cellH - contentH) / 2;
    slots.push({
      art: { x: cx, y: top + art / 2, w: art, h: art },
      name: { x: cx, y: top + art + ARROW_GAP + nameH / 2, w: cellW - 18, h: nameH },
      ...(starRow ? { stars: { x: cx, y: top + head + STAR_ROW_H / 2, w: Math.min(STAR_ROW_W, cellW - 20), h: STAR_ROW_H } } : {}),
      arrow: { x: cx, y: top + head + starH + ARROW_H / 2, w: ARROW_W, h: ARROW_H },
      recipe: { x: cx, y: top + head + starH + ARROW_H + ARROW_GAP + icon / 2, w: 2 * icon + plus + 2 * iconGap, h: icon },
    });
  }
  return { back, ...(flip ? { flip } : {}), tabs, progress, slots, rowRecipes: [], rowArrows: [], icon, plus, iconGap };
}

const MIX_ICON = 80;
const MIX_GAP = 24;
const MIX_PITCH_MAX = 300;

/** Mix page: `rows` rows, each [recipe][arrow][cols stage slots], the whole row centered. */
function mixLayout(worldW: number, back: Rect, tabs: Rect[], progress: Rect, slotCount: number, cols: number, rows: number): BookLayout {
  const icon = MIX_ICON;
  const plus = Math.round(icon * 0.5);
  const iconGap = 8;
  const recipeW = 2 * icon + plus + 2 * iconGap;
  const cellH = (GRID_BOTTOM - GRID_TOP) / rows;
  const lead = recipeW + MIX_GAP + ARROW_W + MIX_GAP;
  // Each stage gets a column wide enough for its name; the picture sits in the middle of it.
  const pitch = Math.floor(Math.min(MIX_PITCH_MAX, (worldW - 2 * MARGIN - lead) / cols));
  const art = Math.min(MIX_ART, pitch - 16);
  const rowW = lead + cols * pitch;
  const left = (worldW - rowW) / 2;
  const slots: BookSlotLayout[] = [];
  const rowRecipes: Rect[] = [];
  const rowArrows: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    const top = GRID_TOP + r * cellH + (cellH - art - MIX_NAME_GAP - MIX_NAME_H) / 2;
    const cy = top + art / 2;
    rowRecipes.push({ x: left + recipeW / 2, y: cy, w: recipeW, h: icon });
    rowArrows.push({ x: left + recipeW + MIX_GAP + ARROW_W / 2, y: cy, w: ARROW_W, h: ARROW_H });
    const slotsLeft = left + lead;
    for (let c = 0; c < cols && r * cols + c < slotCount; c++) {
      const x = slotsLeft + c * pitch + pitch / 2;
      slots.push({ art: { x, y: cy, w: art, h: art }, name: { x, y: top + art + MIX_NAME_GAP + MIX_NAME_H / 2, w: pitch - 18, h: MIX_NAME_H } });
    }
  }
  return { back, tabs, progress, slots, rowRecipes, rowArrows, icon, plus, iconGap };
}
