import Phaser from 'phaser';
import { loadGameData } from '../../data/load';
import { gameSave } from '../../save/device';
import { startPlayer } from '../play';
import { preloadArt } from '../art';

/** Loads and checks the data files and the player list, then shows the player picker, or with exactly one player goes straight to their board. Also loads the painted art (missing pictures fall back to placeholder shapes). */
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
      // Exactly one player: skip the picker. With none or several, the picker shows (or starts new-player choice).
      const players = store.profiles().players;
      if (players.length === 1 && (await startPlayer(this, store, players[0]!))) return;
      this.scene.start('Picker');
    });
  }
}
