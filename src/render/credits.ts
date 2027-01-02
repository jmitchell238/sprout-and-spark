/** The words of the credits screen and its scroll maths (no Phaser). */
import { songLines } from '../audio/songs';

export interface CreditsSection {
  heading: string;
  paragraphs: string[];
}

export function creditsSections(): CreditsSection[] {
  return [
    { heading: 'Music', paragraphs: songLines() },
    {
      heading: 'Sound effects',
      paragraphs: ['Made for this game with ElevenLabs from our own descriptions, then trimmed and volume adjusted.'],
    },
    { heading: 'Software', paragraphs: ['Phaser (MIT), idb-keyval (Apache-2.0), zod (MIT). UI icons by Kenney (CC0).'] },
  ];
}

export function clampScroll(offset: number, contentHeight: number, viewHeight: number): number {
  return Math.min(Math.max(0, offset), Math.max(0, contentHeight - viewHeight));
}

/** A block is drawn only when it fits wholly inside the window. */
export function blockVisible(top: number, height: number, scroll: number, viewHeight: number): boolean {
  const y = top - scroll;
  return y >= 0 && y + height <= viewHeight;
}
