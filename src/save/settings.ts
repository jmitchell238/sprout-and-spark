import { storageKey } from './keys';

/** Device settings for the grown-up and the kids' sound switches. Kept apart from every player's save. */
export interface Settings {
  sound: boolean;
  music: boolean;
}

export const SETTINGS_KEY = storageKey('settings');

export type SettingName = keyof Settings;
export const SETTING_NAMES: readonly SettingName[] = ['sound', 'music'];

export interface TextStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultSettings(): Settings {
  return { sound: true, music: true };
}

/** Stored text to settings. Anything missing or broken reads as the default (on). */
export function parseSettings(raw: string | null): Settings {
  const settings = defaultSettings();
  if (!raw) return settings;
  try {
    const stored = JSON.parse(raw) as Record<string, unknown>;
    for (const name of SETTING_NAMES) if (typeof stored?.[name] === 'boolean') settings[name] = stored[name] as boolean;
  } catch {
    // a broken value is the defaults
  }
  return settings;
}

export function toggled(settings: Settings, name: SettingName): Settings {
  return { ...settings, [name]: !settings[name] };
}

export function loadSettings(storage: TextStorage | null): Settings {
  try {
    return parseSettings(storage?.getItem(SETTINGS_KEY) ?? null);
  } catch {
    return defaultSettings();
  }
}

export function storeSettings(storage: TextStorage | null, settings: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage full or blocked: the switch then lasts until the page closes
  }
}

function browserStorage(): TextStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

let current: Settings | null = null;

/** The live settings (read once from the device). */
export function settingsNow(): Settings {
  current ??= loadSettings(browserStorage());
  return current;
}

/** Flip a switch and keep it on the device. Returns the new settings. */
export function toggleSetting(name: SettingName): Settings {
  current = toggled(settingsNow(), name);
  storeSettings(browserStorage(), current);
  // TODO(sound bead): tell the audio layer (src/audio) that sound or music was switched here.
  return current;
}
