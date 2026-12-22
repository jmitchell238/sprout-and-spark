/**
 * Word wrapping and font sizing for the book's words (no Phaser, so it can be tested in plain Node). Widths are those of
 * bold Arial (and Helvetica, its twin on iPads), so the lines are decided here and the scene only draws them.
 */

/** Bold Arial advance widths in thousandths of the font size. */
const UPPER = [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
const LOWER = [556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500];
const OTHER: Record<string, number> = { ' ': 278, '.': 278, ',': 278, '!': 333, '?': 611, "'": 238, '-': 333, ':': 333, ';': 333 };
for (const digit of '0123456789') OTHER[digit] = 556;

export function textWidth(text: string, px: number): number {
  let units = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    units += code >= 65 && code <= 90 ? UPPER[code - 65]! : code >= 97 && code <= 122 ? LOWER[code - 97]! : (OTHER[ch] ?? 611);
  }
  return (units * px) / 1000;
}

/** Height of one line of bold Arial as drawn. */
export function lineHeight(px: number): number {
  return Math.ceil(px * 1.18);
}

/** Lines no wider than `maxW`, broken between words only (a single word wider than that stays whole). */
export function wrapText(text: string, px: number, maxW: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth(`${last} ${word}`, px) <= maxW) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The same number of lines, as even as they come: wrapped to the narrowest width that does not add a line. */
export function balanceText(text: string, px: number, maxW: number): string[] {
  let best = wrapText(text, px, maxW);
  for (let w = maxW - 4; w > 0; w -= 4) {
    const lines = wrapText(text, px, w);
    if (lines.length > best.length || lines.some((l) => textWidth(l, px) > w)) break;
    best = lines;
  }
  return best;
}

/** The largest font size, up to `max`, at which every text fits the box without cutting a word. */
export function fitFontSize(texts: readonly string[], box: { w: number; h: number }, opts: { max: number; maxLines: number }): number {
  const fits = (px: number): boolean =>
    texts.every((t) => {
      const lines = wrapText(t, px, box.w);
      return lines.length <= opts.maxLines && lines.length * lineHeight(px) <= box.h && lines.every((l) => textWidth(l, px) <= box.w);
    });
  let px = opts.max;
  while (px > 8 && !fits(px)) px--;
  return px;
}
