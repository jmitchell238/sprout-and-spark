/** The songs: what is credited (data/tracks.json, data/music.json) and where each plays (data/music.json). */
import music from '../../data/music.json';
import tracks from '../../data/tracks.json';
import type { Place } from './jukebox';

export interface Song {
  id: string;
  /** Path under the game's base URL. */
  file: string;
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl: string;
  changes: string;
}

export const SONGS: readonly Song[] = [...tracks, ...music.more];

export const PLACES = music.places as unknown as Record<string, Place>;

const WORLDS: Record<string, string> = music.worlds;

/** The list a world plays; a world without one gets the home songs. */
export function worldPlace(world: string): string {
  return WORLDS[world] ?? 'home';
}

export function songFiles(base: string): Record<string, string> {
  return Object.fromEntries(SONGS.map((song) => [song.id, base + song.file]));
}

/**
 * Which list a scene wants, or null to leave the music as it is (Boot, Debug, and Settings, which is opened from both
 * the title and a board). `world` is the world being played.
 */
export function scenePlace(sceneKey: string, world: string): string | null {
  if (sceneKey === 'Fight') return 'fight';
  if (sceneKey === 'Title' || sceneKey === 'GrownUp') return 'home';
  if (['Board', 'Shop', 'Book', 'Map'].includes(sceneKey)) return worldPlace(world);
  return null;
}

/** The credit each song's licence asks for (CC0 asks for none; we name them all the same). */
export function songLines(): string[] {
  return SONGS.map(
    (s) => `"${s.title}" by ${s.author}. Source: ${s.source} Licence: ${s.license}, ${s.licenseUrl} Changes: ${s.changes}.`,
  );
}
