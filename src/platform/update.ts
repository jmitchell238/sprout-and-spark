import { registerSW } from 'virtual:pwa-register';
import { gameSave } from '../save/device';

/**
 * A new version waits until a safe moment. Sprout & Spark has no title screen, so the scenes say when it is safe:
 * the board when nothing is animating or being revealed, the picker always, and the fight, book and map never.
 * Before the reload the waiting save is written out (never waiting more than 1.5 s), so an update loses no progress.
 */
let waiting = false;
let safe = false;
let applying = false;
let apply: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | undefined;

/** Write the pending save (but never wait more than 1.5 s for it). */
export async function flushBeforeReload(): Promise<void> {
  const flush = async (): Promise<void> => {
    try {
      await (await gameSave()).flush();
    } catch {
      // nothing to write
    }
  };
  await Promise.race([flush(), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
}

function applyIfReady(): void {
  if (!waiting || !safe || !apply || applying) return;
  applying = true;
  const run = apply;
  void flushBeforeReload().then(() => {
    applying = false;
    return run(true);
  });
}

export function startUpdates(): void {
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true;
      applyIfReady();
    },
    onRegisteredSW(_url, reg) {
      registration = reg;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          // Coming back to the game with the board idle is a safe moment for a version that arrived meanwhile.
          checkForUpdate();
          applyIfReady();
        }
      });
      setInterval(checkForUpdate, 10 * 60 * 1000);
    },
  });
}

export function checkForUpdate(): void {
  void registration?.update().catch(() => undefined);
}

/** Scenes call this: true when a reload would cost the player nothing (board idle, picker), false otherwise. */
export function setSafe(value: boolean): void {
  safe = value;
  if (value) applyIfReady();
}
