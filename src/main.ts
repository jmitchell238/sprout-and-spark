import Phaser from 'phaser';
import { BoardScene } from './render/scenes/BoardScene';
import { BootScene } from './render/scenes/BootScene';
import { fitScale } from './render/scale';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#fff3d6',
  banner: false,
  scale: fitScale(),
  scene: [BootScene, BoardScene],
};

const game = new Phaser.Game(config);
// Dev server only: lets browser checks find where things are on screen. Not in the build.
if (import.meta.env.DEV) {
  (window as unknown as { __sproutAndSpark: Phaser.Game }).__sproutAndSpark = game;
}
