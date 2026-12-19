/** Every storage key, IndexedDB name and localStorage key starts with this. It is the only place the text is written. */
export const SAVE_PREFIX = 'sprout-and-spark';

/** The full storage key for a logical name such as 'profiles' or 'save.p1'. */
export function storageKey(name: string): string {
  return `${SAVE_PREFIX}.${name}`;
}
