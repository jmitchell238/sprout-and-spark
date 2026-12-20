/**
 * Pure layout of the title screen (no Phaser, so it can be tested in plain Node). The painting has the babies and egg in
 * the middle and open sky above, so: title in the sky, corner buttons on top, and one row along the bottom (the player
 * faces to the left of a big Play button). Every tap target is at least 110 world units.
 */
import { WORLD_H, type Rect } from './feel';

export const CORNER_BTN = 130;
const CORNER_MARGIN = 28;
export const PLAY_SIZE = 220;
export const FACE_BTN = 120;
const FACE_PITCH = 140;
const FACES_GAP = 60;
export const BOTTOM_ROW_Y = 1068;
export const TITLE_Y = 190;
/** The title is never wider than the room between the two corner buttons. */
export const TITLE_SIDE = CORNER_MARGIN + CORNER_BTN + 30;
export const PICK_BTN = 140;
const PICK_PITCH = 175;

export interface TitleLayout {
  /** Back to the Arcade Hub, top-left (drawn only when the game was opened from the hub). */
  back: Rect;
  /** Settings gear, top-right. */
  gear: Rect;
  /** Centre of the title text and the width it may use. */
  titleX: number;
  titleY: number;
  titleMaxW: number;
  play: Rect;
  /** One round face per saved player, then the "+" when there is room (left to right, ending left of Play). */
  faces: Rect[];
  /** Where the small version tag's bottom-right corner is, and the tap area for the five-tap debug menu. */
  versionX: number;
  versionY: number;
  versionHit: Rect;
}

export function titleLayout(worldW: number, items: number): TitleLayout {
  const half = CORNER_BTN / 2;
  const play: Rect = { x: worldW / 2, y: BOTTOM_ROW_Y, w: PLAY_SIZE, h: PLAY_SIZE };
  const right = play.x - PLAY_SIZE / 2 - FACES_GAP - FACE_BTN / 2;
  const faces: Rect[] = Array.from({ length: items }, (_, i) => ({ x: right - (items - 1 - i) * FACE_PITCH, y: BOTTOM_ROW_Y, w: FACE_BTN, h: FACE_BTN }));
  return {
    back: { x: CORNER_MARGIN + half, y: CORNER_MARGIN + half, w: CORNER_BTN, h: CORNER_BTN },
    gear: { x: worldW - CORNER_MARGIN - half, y: CORNER_MARGIN + half, w: CORNER_BTN, h: CORNER_BTN },
    titleX: worldW / 2,
    titleY: TITLE_Y,
    titleMaxW: worldW - 2 * TITLE_SIDE,
    play,
    faces,
    versionX: worldW - 20,
    versionY: WORLD_H - 16,
    versionHit: { x: worldW - 20 - 70, y: WORLD_H - 55, w: 140, h: 110 },
  };
}

export interface PickLayout {
  /** The four element faces to choose from, then a cancel button, centred in one row. */
  faces: Rect[];
  cancel: Rect;
}

/** Choosing a face for a new player: the four faces and a cancel button, in a centred row (Play is hidden meanwhile). */
export function pickLayout(worldW: number, count: number): PickLayout {
  const total = count + 1;
  const x0 = worldW / 2 - ((total - 1) * PICK_PITCH) / 2;
  const rect = (i: number): Rect => ({ x: x0 + i * PICK_PITCH, y: BOTTOM_ROW_Y - 10, w: PICK_BTN, h: PICK_BTN });
  return { faces: Array.from({ length: count }, (_, i) => rect(i)), cancel: rect(count) };
}
