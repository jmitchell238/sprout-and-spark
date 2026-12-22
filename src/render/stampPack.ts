/** Where the next stamp goes on a sheet: left to right in rows. Pure, so it is tested without a browser. */
export const STAMP_PAGE = 1024;
const GAP = 2;

export interface Cursor {
  x: number;
  y: number;
  rowH: number;
}

/** The spot for a `w` x `h` stamp on the sheet with this cursor, and the cursor after it; null when the sheet is full. */
export function packStamp(cursor: Cursor, w: number, h: number, page: number = STAMP_PAGE): { x: number; y: number; next: Cursor } | null {
  let { x, y, rowH } = cursor;
  if (x + w > page) {
    x = 0;
    y += rowH + GAP;
    rowH = 0;
  }
  if (w > page || y + h > page) return null;
  return { x, y, next: { x: x + w + GAP, y, rowH: Math.max(rowH, h) } };
}
