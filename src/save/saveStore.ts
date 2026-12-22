import { buildBackup, type Backup } from './backup';
import { decodeBlob, encodeBlob } from './codec';
import { storageKey } from './keys';
import {
  PROFILES_NAME,
  addPlayer,
  emptyProfiles,
  profilesFrom,
  saveNameFor,
  switchPlayer,
  withPlayer,
  type Player,
  type PlayerFace,
  type Profiles,
} from './profiles';
import { defaultSave, migrateSave, type SaveData } from './types';

/** A place that can hold blobs. Keys given to it are already full storage keys (they start with the prefix). */
export interface BlobStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

/** Runs `run` after `ms`. Tests pass a manual one. */
export type Later = (run: () => void, ms: number) => void;

const realLater: Later = (run, ms) => {
  setTimeout(run, ms);
};

/** A burst of saves (a chain of merges) becomes one write this long after the first one. */
export const SAVE_DEBOUNCE_MS = 250;

/** Told what the store does (for the logs). Never on the tap path; a hook that throws is ignored. */
export interface SaveHooks {
  /** This player's save was loaded and is now the one in use. */
  selected?: (id: string, data: SaveData) => void;
  /** This player's save was written. */
  written?: (id: string, data: SaveData) => void;
  failed?: (error: unknown) => void;
}

const quietly = (run: () => void): void => {
  try {
    run();
  } catch {
    // a hook must not stop saving
  }
};

const LAST_GOOD = '.lastgood';
const CORRUPT = '.corrupt';
/** The whole save from just before the last Big Hatch. */
const BEFORE_HATCH = '.beforehatch';

/**
 * Load and save the device file. Each blob is "SS1:" + base64 JSON + checksum.
 * Every write first copies the previous valid blob to '<key>.lastgood'. A load that cannot read the main blob uses
 * the last good copy, and if that fails too it starts fresh (the unreadable blob is kept as '<key>.corrupt').
 * Nothing here throws to the player: a broken store just means defaults.
 * When `primary` is null (no IndexedDB), everything goes to `fallback`.
 */
export function createSaveStore(primary: BlobStore | null, fallback: BlobStore, later: Later = realLater, hooks: SaveHooks = {}) {
  const active = primary ?? fallback;
  let latest: { id: string; data: SaveData } | null = null;
  let armed = false;
  let pending: Promise<void> = Promise.resolve();
  let profiles: Profiles = emptyProfiles();
  /** The player whose save is in use (saves go here). */
  let activeId: string | null = null;

  function enqueue(job: () => Promise<void>): Promise<void> {
    // One failed write must not stop every later one, and must never reach the player.
    pending = pending.then(job).catch((error: unknown) => quietly(() => hooks.failed?.(error)));
    return pending;
  }

  async function readValid<T>(raw: unknown, accept: (value: unknown) => T | null): Promise<T | null> {
    const decoded = decodeBlob(raw);
    if (!decoded.ok || decoded.value === undefined) return null;
    return accept(decoded.value);
  }

  async function writeBlob(name: string, data: unknown, accept: (value: unknown) => unknown): Promise<void> {
    const key = storageKey(name);
    const existing = await active.get(key);
    if (existing !== undefined && existing !== null && (await readValid(existing, accept)) !== null) {
      await active.set(key + LAST_GOOD, existing);
    }
    await active.set(key, encodeBlob(data));
  }

  /** Main copy (or, once, the other store), else the last good copy, else defaults. Never throws. */
  async function readGood<T>(name: string, accept: (value: unknown) => T | null, empty: () => T): Promise<T> {
    try {
      const key = storageKey(name);
      let raw = await active.get(key);
      if ((raw === undefined || raw === null) && primary) {
        // IndexedDB can fail on one launch and the game then used localStorage; take that copy over.
        raw = await fallback.get(key);
      }
      if (raw === undefined || raw === null) return empty();
      const main = await readValid(raw, accept);
      if (main !== null) return main;
      await active.set(key + CORRUPT, raw);
      const prev = await readValid(await active.get(key + LAST_GOOD), accept);
      return prev ?? empty();
    } catch {
      return empty();
    }
  }

  const acceptProfiles = (value: unknown): Profiles | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? profilesFrom(value) : null;

  const loadSave = (id: string): Promise<SaveData> => readGood(saveNameFor(id), migrateSave, defaultSave);

  function writeNow(): void {
    const job = latest;
    if (!job) return;
    latest = null;
    void enqueue(async () => {
      await writeBlob(saveNameFor(job.id), job.data, migrateSave);
      quietly(() => hooks.written?.(job.id, job.data));
    });
  }

  const store = {
    /** Load the player list. Call once at start. */
    async loadProfiles(): Promise<Profiles> {
      profiles = await readGood(PROFILES_NAME, acceptProfiles, emptyProfiles);
      return profiles;
    },

    profiles(): Profiles {
      return profiles;
    },

    /** The player whose save is in use, if any. */
    currentPlayer(): Player | null {
      return profiles.players.find((p) => p.id === activeId) ?? null;
    },

    /** Add the next player (up to 4) with this face. Returns the new player, or null when full. */
    async addPlayer(face: PlayerFace): Promise<Player | null> {
      const next = addPlayer(profiles, face);
      if (next === profiles) return null;
      const added = next.players.find((p) => !profiles.players.some((q) => q.id === p.id)) ?? null;
      profiles = next;
      await enqueue(() => writeBlob(PROFILES_NAME, profiles, acceptProfiles));
      return added;
    },

    /** Finish any pending write, make this player current, remember that, and load their save. Null for an unknown id. */
    async select(id: string): Promise<SaveData | null> {
      if (!profiles.players.some((p) => p.id === id)) return null;
      writeNow();
      await pending;
      const save = await loadSave(id);
      activeId = id;
      quietly(() => hooks.selected?.(id, save));
      profiles = switchPlayer(profiles, id);
      await enqueue(() => writeBlob(PROFILES_NAME, profiles, acceptProfiles));
      return save;
    },

    /** Write the current player's save soon (a burst becomes one write; the last one wins). Ignored with no player. */
    save(data: SaveData): void {
      if (activeId === null) return;
      latest = { id: activeId, data };
      if (armed) return;
      armed = true;
      later(() => {
        armed = false;
        writeNow();
      }, SAVE_DEBOUNCE_MS);
    },

    /** Write what is waiting right now (the page is hiding). */
    flush(): Promise<void> {
      writeNow();
      return pending;
    },

    /**
     * The Big Hatch of the current player: `before` is kept, then `after` becomes the save. In this order, and `after` only
     * when the copy was written, so closing the game in between loses nothing. False when it did not happen.
     * Nothing may save the old game after this call.
     */
    async hatch(before: SaveData, after: SaveData): Promise<boolean> {
      const id = activeId;
      if (id === null) return false;
      latest = null;
      let done = false;
      await enqueue(async () => {
        await active.set(storageKey(saveNameFor(id)) + BEFORE_HATCH, encodeBlob(before));
        await writeBlob(saveNameFor(id), after, migrateSave);
        done = true;
      });
      // The old game goes on: what was waiting to be written still counts.
      if (!done) store.save(before);
      else quietly(() => hooks.written?.(id, after));
      return done;
    },

    /** The save from before the current player's last Big Hatch, or null when there is none to go back to. */
    async beforeHatch(): Promise<SaveData | null> {
      if (activeId === null) return null;
      try {
        return await readValid(await active.get(storageKey(saveNameFor(activeId)) + BEFORE_HATCH), migrateSave);
      } catch {
        return null;
      }
    },

    /** Go back to before the last Big Hatch (once). Null when there is nothing to go back to. */
    async undoHatch(): Promise<SaveData | null> {
      const id = activeId;
      const old = await store.beforeHatch();
      if (id === null || !old) return null;
      latest = null;
      let done = false;
      await enqueue(async () => {
        await writeBlob(saveNameFor(id), old, migrateSave);
        done = true;
        await active.set(storageKey(saveNameFor(id)) + BEFORE_HATCH, '');
      });
      return done ? old : null;
    },

    /** One player's save as backup text. */
    async exportPlayer(id: string, date: string): Promise<string | null> {
      const player = profiles.players.find((p) => p.id === id);
      if (!player) return null;
      await store.flush();
      return buildBackup(player, await loadSave(id), date);
    },

    /** Put a checked backup into its player slot (adding the player if there is room). Null when there is no room. */
    async restorePlayer(backup: Backup): Promise<SaveData | null> {
      const next = withPlayer(profiles, backup.player);
      if (!next.players.some((p) => p.id === backup.player.id)) return null;
      if (activeId === backup.player.id) {
        latest = null;
        armed = false;
      }
      await pending;
      profiles = next;
      await enqueue(() => writeBlob(PROFILES_NAME, profiles, acceptProfiles));
      await enqueue(() => writeBlob(saveNameFor(backup.player.id), backup.save, migrateSave));
      return backup.save;
    },

    /** Resolves when the last write has finished. */
    idle(): Promise<void> {
      return pending;
    },
  };
  return store;
}

export type SaveStore = ReturnType<typeof createSaveStore>;
