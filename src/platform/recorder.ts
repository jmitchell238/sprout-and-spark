import { createStore, get, set } from 'idb-keyval';
import { loadGameData } from '../data/load';
import { SAVE_PREFIX } from '../save/keys';
import { createPlayLog, type PlayStore } from '../save/playLog';
import { logWarn } from './log';

function devicePlayStore(): PlayStore | null {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = createStore(`${SAVE_PREFIX}-playlog`, 'kv');
    return { get: async () => get('playlog', db), set: async (value) => set('playlog', value, db) };
  } catch {
    return null;
  }
}

/** The one play log for the running game. */
export const playLog = createPlayLog({
  store: devicePlayStore(),
  now: () => Date.now(),
  data: loadGameData(),
  onError: (error) => logWarn('playlog', 'storage failed', { error: String(error) }),
});
