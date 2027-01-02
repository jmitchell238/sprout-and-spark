/** Pure layout of the settings panel (no Phaser): a wooden frame in the middle with three big round buttons and a close button. */
import { WORLD_H, type Rect } from './feel';

export const SETTINGS_BTN = 190;
const BTN_PITCH = 260;
export const CLOSE_BTN = 120;

export interface SettingsLayout {
  panel: Rect;
  /** Switch player (faces), sound and music, left to right. */
  faces: Rect;
  sound: Rect;
  music: Rect;
  close: Rect;
  /** The small "i" in the lower corner: the credits. */
  credits: Rect;
}

export function settingsLayout(worldW: number): SettingsLayout {
  const cx = worldW / 2;
  const cy = WORLD_H / 2;
  const panel: Rect = { x: cx, y: cy, w: Math.min(worldW - 200, 1100), h: 560 };
  const btn = (i: number): Rect => ({ x: cx + (i - 1) * BTN_PITCH, y: cy + 10, w: SETTINGS_BTN, h: SETTINGS_BTN });
  return {
    panel,
    faces: btn(0),
    sound: btn(1),
    music: btn(2),
    close: { x: panel.x + panel.w / 2 - 40, y: panel.y - panel.h / 2 + 40, w: CLOSE_BTN, h: CLOSE_BTN },
    credits: { x: panel.x + panel.w / 2 - 70, y: panel.y + panel.h / 2 - 70, w: CLOSE_BTN, h: CLOSE_BTN },
  };
}
