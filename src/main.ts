import Phaser from 'phaser';
import { BoardScene } from './render/scenes/BoardScene';
import { BookScene } from './render/scenes/BookScene';
import { ShopScene } from './render/scenes/ShopScene';
import { MapScene } from './render/scenes/MapScene';
import { FightScene } from './render/scenes/FightScene';
import { BootScene } from './render/scenes/BootScene';
import { TitleScene } from './render/scenes/TitleScene';
import { SettingsScene } from './render/scenes/SettingsScene';
import { CreditsScene } from './render/scenes/CreditsScene';
import { DebugScene } from './render/scenes/DebugScene';
import { WorldsScene } from './render/scenes/WorldsScene';
import { ValleyScene } from './render/scenes/ValleyScene';
import { HatchScene } from './render/scenes/HatchScene';
import { GrownUpScene } from './render/scenes/GrownUpScene';
import { startDiagnostics, watchGame } from './platform/diagnostics';
import { gameSave } from './save/device';
import { startUpdates } from './platform/update';
import { fitScale, watchScreenShape } from './render/scale';
import { installAudio } from './audio/audio';
import { settingsNow } from './save/settings';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#fff3d6',
  banner: false,
  scale: fitScale(),
  scene: [BootScene, TitleScene, BoardScene, FightScene, BookScene, MapScene, ValleyScene, WorldsScene, HatchScene, ShopScene, SettingsScene, CreditsScene, DebugScene, GrownUpScene],
};

startDiagnostics();
installAudio(settingsNow());
const game = new Phaser.Game(config);
watchScreenShape(game);
watchGame(game);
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
