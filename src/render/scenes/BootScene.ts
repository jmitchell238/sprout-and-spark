import Phaser from 'phaser';
import { loadGameData } from '../../data/load';

/** Loads and checks the data files, then starts the board. Placeholder art needs no loading. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const data = loadGameData();
    this.registry.set('data', data);
    this.scene.start('Board');
  }
}
