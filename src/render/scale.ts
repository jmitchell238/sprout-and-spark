import Phaser from 'phaser';
import { WORLD_H, worldWidthFor } from './feel';

export const WORLD_HEIGHT = WORLD_H;

/**
 * The world is always 1200 high; its width follows the screen shape (1600 to 2800) so wide screens are filled.
 * Scale.FIT shows the whole world; `watchScreenShape` changes the width when the window changes shape.
 */
/** The size the game actually has to fit: the #game parent box (not the window, which can differ by bars and scrollbars). */
export function viewSize(): { w: number; h: number } {
  const el = document.getElementById('game');
  const w = el?.clientWidth || window.innerWidth;
  const h = el?.clientHeight || window.innerHeight;
  return { w, h };
}

export function fitScale(): Phaser.Types.Core.GameConfig['scale'] {
  return {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: worldWidthFor(viewSize().w, viewSize().h),
    height: WORLD_HEIGHT,
  };
}

/** Keep the world width matched to the screen: on resize and rotation (iOS reports the new size a moment late). */
export function watchScreenShape(game: Phaser.Game): void {
  const apply = (): void => {
    const v = viewSize();
    const w = worldWidthFor(v.w, v.h);
    if (w !== game.scale.gameSize.width) game.scale.setGameSize(w, WORLD_HEIGHT);
    else game.scale.refresh();
  };
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => {
    apply();
    window.setTimeout(apply, 150);
    window.setTimeout(apply, 500);
  });
  window.visualViewport?.addEventListener('resize', apply);
  const box = document.getElementById('game');
  if (box && typeof ResizeObserver !== 'undefined') new ResizeObserver(apply).observe(box);
  window.setTimeout(apply, 0);
}
