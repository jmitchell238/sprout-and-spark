/**
 * "Did the player come from the Arcade Hub?" The title screen shows a Back-to-Arcade button only then.
 * The test is pure (`cameFromHub`); `detectHub` and `goToHub` are the small bits that touch the page.
 * The hub should open the game with `?from=hub` (a referrer containing '/arcade-hub' also works, but browsers may trim it).
 */

export const HUB_URL = 'https://jmitchell238.github.io/arcade-hub/';
/** sessionStorage flag set once the hub is detected, so it survives reloads (the auto-update reload) and in-game navigation. */
export const HUB_FLAG = 'ss-from-hub';

/** True when the address has ?from=hub, the referrer is the hub, or the flag was already stored this session. */
export function cameFromHub(referrer: string, search: string, stored: string | null): boolean {
  if (stored === '1') return true;
  try {
    if (new URLSearchParams(search).get('from') === 'hub') return true;
  } catch {
    // a malformed query is the same as none
  }
  return referrer.includes('/arcade-hub');
}

/** Reads the page (referrer, address, sessionStorage), remembers a positive answer, and returns it. False when nothing is available. */
export function detectHub(): boolean {
  let stored: string | null = null;
  try {
    stored = globalThis.sessionStorage?.getItem(HUB_FLAG) ?? null;
  } catch {
    stored = null;
  }
  const referrer = typeof document === 'undefined' ? '' : document.referrer;
  const search = globalThis.location?.search ?? '';
  const yes = cameFromHub(referrer, search, stored);
  if (yes && stored !== '1') {
    try {
      globalThis.sessionStorage?.setItem(HUB_FLAG, '1');
    } catch {
      // private mode: the answer just is not remembered
    }
  }
  return yes;
}

/** Leave the game for the Arcade Hub (the only external link the game has). */
export function goToHub(): void {
  globalThis.location.href = HUB_URL;
}
