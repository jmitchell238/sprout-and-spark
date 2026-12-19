import { describe, expect, it } from 'vitest';
import type { BoardEvent } from '../src/sim/board';
import { cellAtPoint, cellCenter, exceedsDragThreshold, gridLayout, planAnimation, stepDurations, hybridParents, chainSquashBoost, CHAIN_BUDGET_MS, LAND_POP_MS, hatchTimings, worldWidthFor, boardLayout, rowCenterX, WORLD_H, STAR_TEXT_DX, STAR_TEXT_W, fightPositions, type Rect } from '../src/render/feel';

const box = { left: 80, top: 300, maxW: 1000, maxH: 800, cellMax: 200 };

describe('gridLayout and cell hit maths', () => {
  const layout = gridLayout(4, 3, box);

  it('uses the biggest cell that fits and centers the grid', () => {
    expect(layout.cell).toBe(200);
    expect(layout.left).toBe(80 + (1000 - 800) / 2);
  });

  it('never makes a cell smaller than 110 for the grids in the data', () => {
    expect(gridLayout(8, 6, box).cell).toBeGreaterThanOrEqual(110);
    expect(gridLayout(9, 7, box).cell).toBeGreaterThanOrEqual(110);
  });

  it('finds the cell under a point, including via cellCenter', () => {
    for (let i = 0; i < 12; i++) {
      const c = cellCenter(layout, i);
      expect(cellAtPoint(layout, c.x, c.y)).toBe(i);
    }
  });

  it('returns null outside the grid', () => {
    expect(cellAtPoint(layout, layout.left - 1, layout.top + 10)).toBeNull();
    expect(cellAtPoint(layout, layout.left + 10, layout.top - 1)).toBeNull();
    expect(cellAtPoint(layout, layout.left + 4 * layout.cell, layout.top + 10)).toBeNull();
    expect(cellAtPoint(layout, layout.left + 10, layout.top + 3 * layout.cell)).toBeNull();
  });

  it('puts cell edges in the cell after the line', () => {
    expect(cellAtPoint(layout, layout.left + layout.cell, layout.top)).toBe(1);
    expect(cellAtPoint(layout, layout.left, layout.top + layout.cell)).toBe(4);
  });
});

describe('exceedsDragThreshold', () => {
  it('is false for a small wobble and true past the threshold', () => {
    expect(exceedsDragThreshold(5, 5, 20)).toBe(false);
    expect(exceedsDragThreshold(20, 0, 20)).toBe(false);
    expect(exceedsDragThreshold(15, 15, 20)).toBe(true);
    expect(exceedsDragThreshold(0, -21, 20)).toBe(true);
  });
});

describe('planAnimation', () => {
  it('numbers hatches in order', () => {
    const events: BoardEvent[] = [
      { type: 'hatch', index: 0, kind: 'fire', level: 1, lucky: false },
      { type: 'hatch', index: 2, kind: 'water', level: 2, lucky: true },
    ];
    const steps = planAnimation(events);
    expect(steps).toEqual([
      { type: 'hatch', index: 0, kind: 'fire', level: 1, lucky: false, order: 0 },
      { type: 'hatch', index: 2, kind: 'water', level: 2, lucky: true, order: 1 },
    ]);
  });

  it('turns a merge and its chain into ordered hops', () => {
    const events: BoardEvent[] = [
      { type: 'merge', from: 3, to: 1, kind: 'fire', level: 2, chain: false },
      { type: 'merge', from: 7, to: 1, kind: 'fire', level: 3, chain: true },
    ];
    const steps = planAnimation(events);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ type: 'hop', from: 3, to: 1, level: 2, mix: false, chain: false, skipTravel: false });
    expect(steps[1]).toMatchObject({ type: 'hop', from: 7, to: 1, level: 3, mix: false, chain: true, skipTravel: false });
  });

  it('animates a mix as a hop with mix set', () => {
    const events: BoardEvent[] = [{ type: 'mix', from: 0, to: 5, a: 'fire', b: 'water', kind: 'steam', level: 3 }];
    expect(planAnimation(events)[0]).toMatchObject({ type: 'hop', from: 0, to: 5, kind: 'steam', mix: true, chain: false });
  });

  it('skips the travel of the dragged piece only on its first hop', () => {
    const events: BoardEvent[] = [
      { type: 'merge', from: 2, to: 6, kind: 'earth', level: 2, chain: false },
      { type: 'merge', from: 2, to: 6, kind: 'earth', level: 3, chain: true },
    ];
    const steps = planAnimation(events, 2);
    expect(steps.map((s) => (s.type === 'hop' ? s.skipTravel : null))).toEqual([true, false]);
  });

  it('gives an empty plan for no events', () => {
    expect(planAnimation([])).toEqual([]);
  });
});

describe('stepDurations', () => {
  const total = (n: number, bases?: number[]): number => stepDurations(n, bases).reduce((a, b) => a + b, 0) + LAND_POP_MS;

  it('is empty for no steps, and 200 ms for a single hop', () => {
    expect(stepDurations(0)).toEqual([]);
    expect(stepDurations(1)).toEqual([200]);
  });

  it('uses 150 ms for chain hops', () => {
    expect(stepDurations(3)).toEqual([200, 150, 150]);
  });

  it('finishes a chain of 6 in under 1.5 s', () => {
    expect(total(6)).toBeLessThan(1500);
  });

  it('keeps long chains under the cap with a sensible minimum', () => {
    expect(total(20)).toBeLessThan(1500);
    expect(Math.min(...stepDurations(20))).toBeGreaterThanOrEqual(60);
  });

  it('lets the cap win when the minimum would break it', () => {
    expect(total(60)).toBeLessThanOrEqual(CHAIN_BUDGET_MS + 1e-6);
  });

  it('fits a longer mix hop first in the cap too', () => {
    expect(total(6, [300])).toBeLessThan(1500);
    expect(stepDurations(1, [300])).toEqual([300]);
  });
});

describe('hybridParents and chainSquashBoost', () => {
  const mixes = [{ a: 'fire', b: 'water', result: 'steam' }];
  it('finds a hybrid parents, and null for others', () => {
    expect(hybridParents(mixes, 'steam')).toEqual(['fire', 'water']);
    expect(hybridParents(mixes, 'fire')).toBeNull();
  });
  it('grows with chain position but stays small', () => {
    expect(chainSquashBoost(0)).toBe(0);
    expect(chainSquashBoost(3)).toBeGreaterThan(chainSquashBoost(1));
    expect(chainSquashBoost(99)).toBeLessThanOrEqual(0.15);
  });
});

describe('hatchTimings', () => {
  const lastEnd = (n: number) => Math.max(...hatchTimings(n).map((t) => t.end));
  it('finishes a 4x3 board in under 1.5 s', () => {
    expect(hatchTimings(12)).toHaveLength(12);
    expect(lastEnd(12)).toBeLessThan(1500);
  });
  it('finishes a 5x5 board in under 1.5 s', () => {
    expect(hatchTimings(25)).toHaveLength(25);
    expect(lastEnd(25)).toBeLessThan(1500);
  });
  it('one egg has no stagger and a reasonable length', () => {
    const [t] = hatchTimings(1);
    expect(t!.delay).toBe(0);
    expect(t!.end).toBeGreaterThan(300);
    expect(t!.end).toBeLessThan(1000);
  });
  it('starts eggs in event order', () => {
    const t = hatchTimings(12);
    for (let i = 1; i < t.length; i++) expect(t[i]!.delay).toBeGreaterThan(t[i - 1]!.delay);
  });
  it('handles zero eggs', () => {
    expect(hatchTimings(0)).toEqual([]);
  });
});

describe('worldWidthFor', () => {
  it('follows the screen shape and clamps', () => {
    expect(worldWidthFor(844, 390)).toBe(2597);
    expect(worldWidthFor(1180, 820)).toBe(1727);
    expect(worldWidthFor(1024, 768)).toBe(1600);
    expect(worldWidthFor(390, 844)).toBe(1600);
    expect(worldWidthFor(5000, 400)).toBe(2800);
    expect(worldWidthFor(0, 0)).toBe(1600);
  });
});

describe('boardLayout', () => {
  const sizes: [number, number][] = [[4, 3], [4, 4], [5, 4], [5, 5]];
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 2200, 2597, 2800]) {
    for (const [cols, rows] of sizes) {
      it(`fits ${cols}x${rows} at width ${w}`, () => {
        const l = boardLayout(w, cols, rows);
        const g = l.grid;
        expect(g.cell).toBeGreaterThanOrEqual(110);
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        for (const r of [l.egg, l.sword]) {
          expect(r.w).toBeGreaterThanOrEqual(110);
          expect(r.h).toBeGreaterThanOrEqual(110);
          expect(r.x - r.w / 2).toBeGreaterThanOrEqual(g.left + g.cell * cols);
          expect(r.x + r.w / 2).toBeLessThanOrEqual(w);
          expect(r.y - r.h / 2).toBeGreaterThanOrEqual(0);
          expect(r.y + r.h / 2).toBeLessThanOrEqual(WORLD_H);
          expect(overlap(r, gridRect)).toBe(false);
        }
        expect(overlap(l.egg, l.sword)).toBe(false);
        expect(l.sword.y).toBeLessThan(l.egg.y);
        expect(g.left).toBeGreaterThanOrEqual(0);
        expect(g.top + g.cell * rows).toBeLessThanOrEqual(WORLD_H);
        expect(l.versionX).toBeLessThanOrEqual(w);
        expect(g.top).toBeGreaterThanOrEqual(170);
        // enemy row and star total stay above the grid and inside the world
        expect(l.enemyX).toBeGreaterThan(0);
        expect(l.enemyX).toBeLessThan(w);
        expect(l.enemyY).toBeLessThan(g.top);
        expect(l.starX).toBeGreaterThan(0);
        expect(l.starY).toBeLessThan(g.top);
      });
    }
  }
});

describe('boardLayout size', () => {
  it('4x3 cells fill the height on wide worlds and are width-limited at 1600', () => {
    expect(boardLayout(2597, 4, 3).grid.cell).toBe(300);
    expect(boardLayout(1600, 4, 3).grid.cell).toBeGreaterThanOrEqual(260);
    expect(boardLayout(1600, 5, 5).grid.cell).toBeGreaterThanOrEqual(110);
    expect(boardLayout(2597, 4, 3).egg.h).toBe(450);
  });
});

describe('boardLayout bottom margin', () => {
  it('the grid, sword and egg end at least 80 units above the world bottom', () => {
    for (let w = 1600; w <= 2800; w += 100) {
      for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5]] as [number, number][]) {
        const l = boardLayout(w, cols, rows);
        expect(l.grid.top + l.grid.cell * rows).toBeLessThanOrEqual(WORLD_H - 80);
        expect(l.egg.y + l.egg.h / 2).toBeLessThanOrEqual(WORLD_H - 80);
        expect(l.grid.top).toBeGreaterThanOrEqual(170);
      }
    }
  });
  it('world width matches common viewport shapes', () => {
    expect(worldWidthFor(1536, 860)).toBe(2143);
    expect(worldWidthFor(1536, 760)).toBe(2425);
    expect(worldWidthFor(1180, 820)).toBe(1727);
    expect(worldWidthFor(844, 390)).toBe(2597);
  });
});

describe('fightPositions', () => {
  const area: Rect = { x: 100, y: 200, w: 700, h: 900 };
  it('keeps every spot inside the area, apart from each other', () => {
    for (const n of [1, 2, 4, 7, 12, 25]) {
      const { cell, points } = fightPositions(n, area, 220);
      expect(points).toHaveLength(n);
      expect(cell).toBeGreaterThan(0);
      expect(cell).toBeLessThanOrEqual(220);
      for (const p of points) {
        expect(p.x - cell / 2).toBeGreaterThanOrEqual(area.x - 1);
        expect(p.x + cell / 2).toBeLessThanOrEqual(area.x + area.w + 1);
        expect(p.y - cell / 2).toBeGreaterThanOrEqual(area.y - 1);
        expect(p.y + cell / 2).toBeLessThanOrEqual(area.y + area.h + 1);
      }
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) expect(Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y)).toBeGreaterThanOrEqual(cell - 1);
    }
  });
  it('handles zero fighters', () => {
    expect(fightPositions(0, area, 200).points).toEqual([]);
  });
});

describe('rowCenterX', () => {
  it('centers a row', () => {
    expect(rowCenterX(2000, 3, 1, 300)).toBe(1000);
    expect(rowCenterX(2000, 2, 0, 300)).toBe(850);
  });
});

describe('boardLayout face button', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (let w = 1600; w <= 2800; w += 200) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5]] as [number, number][]) {
      it(`face button is clear of everything at ${cols}x${rows}, width ${w}`, () => {
        const l = boardLayout(w, cols, rows);
        const g = l.grid;
        expect(l.face.w).toBeGreaterThanOrEqual(110);
        expect(l.face.h).toBeGreaterThanOrEqual(110);
        expect(l.face.x - l.face.w / 2).toBeGreaterThanOrEqual(0);
        expect(l.face.y - l.face.h / 2).toBeGreaterThanOrEqual(0);
        expect(l.face.x + l.face.w / 2).toBeLessThanOrEqual(w);
        expect(l.face.y + l.face.h / 2).toBeLessThanOrEqual(g.top);
        // star icon (radius 34) and its number (up to STAR_TEXT_W wide) form one box
        const starLeft = l.starX - 34;
        const starRight = l.starX + STAR_TEXT_DX + STAR_TEXT_W;
        const star: Rect = { x: (starLeft + starRight) / 2, y: l.starY, w: starRight - starLeft, h: 70 };
        // enemy row: up to 6 enemies, 110 apart, boss radius 50
        const enemyW = 6 * 110;
        const enemies: Rect = { x: l.enemyX, y: l.enemyY, w: enemyW, h: 110 };
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        expect(overlap(l.face, star)).toBe(false);
        expect(overlap(l.face, enemies)).toBe(false);
        expect(overlap(star, enemies)).toBe(false);
        expect(overlap(l.face, gridRect)).toBe(false);
        expect(overlap(star, gridRect)).toBe(false);
        expect(overlap(l.face, l.sword)).toBe(false);
        expect(overlap(l.face, l.egg)).toBe(false);
        expect(star.x + star.w / 2).toBeLessThanOrEqual(w);
      });
    }
  }
});
