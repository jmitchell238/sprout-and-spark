import Phaser from 'phaser';
import { loadGameData } from '../../data/load';
import { gameSave } from '../../save/device';
import { startPlayer } from '../play';
import { PLAYER_FACES } from '../../save/profiles';
import { preloadArt } from '../art';

/** Loads and checks the data files and the player list, then shows the player picker, or with one player (or none: the first player is made automatically) goes straight to their board. Also loads the painted art (missing pictures fall back to placeholder shapes). */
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
      // Nobody yet (first launch): make the first player with the first face and go straight to the board.
      // Exactly one player: skip the picker. With several, the picker shows. More players are added from the face button.
      if (store.profiles().players.length === 0) {
        const first = await store.addPlayer(PLAYER_FACES[0]);
        if (first && (await startPlayer(this, store, first))) return;
      }
      const players = store.profiles().players;
      if (players.length === 1 && (await startPlayer(this, store, players[0]!))) return;
      this.scene.start('Picker');
    });
  }
}
