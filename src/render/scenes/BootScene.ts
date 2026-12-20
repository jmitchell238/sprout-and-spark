import Phaser from 'phaser';
import { loadGameData } from '../../data/load';
import { gameSave } from '../../save/device';
import { preloadArt } from '../art';

/** Loads and checks the data files and the player list, then always shows the title screen. Also loads the painted art (missing pictures fall back to placeholder shapes). */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    preloadArt(this);
  }

  create(): void {
    const data = loadGameData();
    this.registry.set('data', data);
    void gameSave().then(async (store) => {
      await store.loadProfiles();
      this.registry.set('saveStore', store);
      // The title screen holds the player faces and the Play button; with nobody saved yet, Play makes the first player.
      this.scene.start('Title');
    });
  }
}
