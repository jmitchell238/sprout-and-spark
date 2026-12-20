import Phaser from 'phaser';
import { BoardScene } from './render/scenes/BoardScene';
import { BookScene } from './render/scenes/BookScene';
import { MapScene } from './render/scenes/MapScene';
import { FightScene } from './render/scenes/FightScene';
import { BootScene } from './render/scenes/BootScene';
import { PickerScene } from './render/scenes/PickerScene';
import { gameSave } from './save/device';
import { startUpdates } from './platform/update';
import { fitScale, watchScreenShape } from './render/scale';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#fff3d6',
  banner: false,
  scale: fitScale(),
  scene: [BootScene, PickerScene, BoardScene, FightScene, BookScene, MapScene],
};

const game = new Phaser.Game(config);
watchScreenShape(game);
// Dev server only: lets browser checks find where things are on screen. Not in the build.
if (import.meta.env.DEV) {
  (window as unknown as { __sproutAndSpark: Phaser.Game }).__sproutAndSpark = game;
}

// Write any waiting save when the page is hidden or closed (the save is otherwise written a moment after each change).
const flushSave = (): void => void gameSave().then((store) => store.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});
window.addEventListener('pagehide', flushSave);

// Pick up new versions by themselves (switched on only at a safe moment, see src/platform/update.ts).
startUpdates();
