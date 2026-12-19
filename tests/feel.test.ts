import { describe, expect, it } from 'vitest';
import type { BoardEvent } from '../src/sim/board';
import { cellAtPoint, cellCenter, exceedsDragThreshold, gridLayout, planAnimation } from '../src/render/feel';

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
