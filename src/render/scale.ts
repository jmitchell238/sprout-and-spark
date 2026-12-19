import Phaser from 'phaser';
import { WORLD_H, worldWidthFor } from './feel';

export const WORLD_HEIGHT = WORLD_H;

/**
 * The world is always 1200 high; its width follows the screen shape (1600 to 2800) so wide screens are filled.
 * Scale.FIT shows the whole world; `watchScreenShape` changes the width when the window changes shape.
 */
export function fitScale(): Phaser.Types.Core.GameConfig['scale'] {
  return {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: worldWidthFor(window.innerWidth, window.innerHeight),
    height: WORLD_HEIGHT,
  };
}

/** Keep the world width matched to the screen: on resize and rotation (iOS reports the new size a moment late). */
export function watchScreenShape(game: Phaser.Game): void {
  const apply = (): void => {
    const w = worldWidthFor(window.innerWidth, window.innerHeight);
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
}
