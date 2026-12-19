import Phaser from 'phaser';
import { loadGameData } from '../../data/load';
import { gameSave } from '../../save/device';

/** Loads and checks the data files and the player list, then shows the player picker. Placeholder art needs no loading. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const data = loadGameData();
    this.registry.set('data', data);
    void gameSave().then(async (store) => {
      await store.loadProfiles();
      this.registry.set('saveStore', store);
      this.scene.start('Picker');
    });
  }
}
