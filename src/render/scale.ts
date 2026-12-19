import Phaser from 'phaser';

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 1200;

/** Landscape iPad: a 1600 x 1200 world scaled to fit the screen and centered. */
export function fitScale(): Phaser.Types.Core.GameConfig['scale'] {
  return {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
  };
}
