import type Phaser from 'phaser';
import type { Player } from '../save/profiles';
import type { SaveStore } from '../save/saveStore';

/**
 * Make this player current, load their save and start their board. Returns false (and starts nothing) when the
 * player is unknown. Shared by the title screen's faces and Play button so a board is always started the same way.
 */
export async function startPlayer(scene: Phaser.Scene, store: SaveStore, player: Player): Promise<boolean> {
  const save = await store.select(player.id);
  if (!save) return false;
  scene.scene.start('Board', { save });
  return true;
}
