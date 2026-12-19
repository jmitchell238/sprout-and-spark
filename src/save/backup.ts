import { decodeBlob, encodeBlob } from './codec';
import { SAVE_PREFIX } from './keys';
import { readPlayer, type Player } from './profiles';
import { migrateSave, type SaveData } from './types';

/** One player and their save, as a text file a grown-up can keep. */
export interface Backup {
  player: Player;
  save: SaveData;
}

const KIND = `${SAVE_PREFIX}-backup`;

export function backupFileName(playerId: string, date: string): string {
  return `${SAVE_PREFIX}-${playerId}-${date}.txt`;
}

/** One encoded string (SS1:...) holding the whole backup. */
export function buildBackup(player: Player, save: SaveData, createdAt: string): string {
  return encodeBlob({ kind: KIND, version: 1, createdAt, player, save });
}

export type ParsedBackup = { ok: true; backup: Backup; createdAt: string } | { ok: false; reason: string };

/** Check a backup text: the checksum, the shape, and that the save reads cleanly. */
export function parseBackup(text: string): ParsedBackup {
  const decoded = decodeBlob(text.trim());
  if (!decoded.ok) return { ok: false, reason: decoded.reason };
  const value = decoded.value;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, reason: 'not a backup' };
  const record = value as Record<string, unknown>;
  if (record.kind !== KIND || record.version !== 1) return { ok: false, reason: 'not a Sprout & Spark backup' };
  const player = readPlayer(record.player);
  if (!player) return { ok: false, reason: 'no player' };
  const save = migrateSave(record.save);
  if (!save) return { ok: false, reason: 'save is damaged' };
  return { ok: true, backup: { player, save }, createdAt: typeof record.createdAt === 'string' ? record.createdAt : '' };
}
