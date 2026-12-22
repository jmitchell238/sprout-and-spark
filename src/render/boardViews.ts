/** Which of the board's pictures can stay and which must be made again. Pure, so it is tested without a browser. */
import { megaOf, type Cell, type Piece } from '../sim/board';

/** Everything a piece's picture is made from: the creature and the size of a cell. */
export function viewKey(p: Piece, cell: number): string {
  return `${p.kind}:${p.level}:${p.lucky ? 1 : 0}:${p.champion ? 1 : 0}:${megaOf(p)}:${cell}`;
}

/**
 * The cells whose picture must be thrown away: the cell is empty or gone, holds something else, the cells changed size,
 * or an animation reached inside the picture (`dirty`), so moving it back into place is not enough.
 */
export function staleViews(cells: readonly Cell[], views: ReadonlyMap<number, { key: string; dirty?: boolean }>, cell: number): number[] {
  const out: number[] = [];
  for (const [index, view] of views) {
    const piece = cells[index];
    if (!piece || view.dirty || view.key !== viewKey(piece, cell)) out.push(index);
  }
  return out;
}
