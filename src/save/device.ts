import { createStore, get, set } from 'idb-keyval';
import { saveHooks, saveFellBack } from '../platform/diagnostics';
import { SAVE_PREFIX } from './keys';
import { createSaveStore, type BlobStore, type Later, type SaveStore } from './saveStore';

/** localStorage fallback. The key it is given already starts with the prefix. Broken text is returned as-is. */
export function localStorageStore(): BlobStore {
  return {
    async get(key: string): Promise<unknown> {
      const text = localStorage.getItem(key);
      if (text === null) return undefined;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return text;
      }
    },
    async set(key: string, value: unknown): Promise<void> {
      localStorage.setItem(key, JSON.stringify(value));
    },
  };
}

function idbStore(): BlobStore {
  const db = createStore(SAVE_PREFIX, 'kv');
  return {
    get: (key) => get(key, db),
    set: (key, value) => set(key, value, db),
  };
}

let opening: Promise<SaveStore> | null = null;

/** The one save store for the running game. IndexedDB when it works, otherwise localStorage. */
export function gameSave(): Promise<SaveStore> {
  opening ??= openGameSave();
  return opening;
}

async function openGameSave(): Promise<SaveStore> {
  const fallback = localStorageStore();
  const later: Later = (run, ms) => void setTimeout(run, ms);
  if (typeof indexedDB === 'undefined') return createSaveStore(null, fallback, later, saveHooks);
  try {
    const primary = idbStore();
    await primary.get(`${SAVE_PREFIX}.probe`);
    return createSaveStore(primary, fallback, later, saveHooks);
  } catch (error) {
    saveFellBack(error);
    return createSaveStore(null, fallback, later, saveHooks);
  }
}

let asked = 0;
let granted = false;

/** Ask the browser to keep the save (it may clear site data otherwise). Stops asking once granted or after 3 tries. */
export function askToPersist(): Promise<boolean | null> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!storage?.persist || granted || asked >= 3) return Promise.resolve(granted ? true : null);
  asked += 1;
  return storage
    .persist()
    .then((ok) => {
      granted = ok;
      return ok;
    })
    .catch(() => null);
}
