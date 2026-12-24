import { loadGameData } from '../src/data/load';
import { createBoard } from '../src/sim/board';
import { creaturePower, enemyTeamFor, simulateFight } from '../src/sim/fight';
import { mulberry32 } from '../src/sim/rng';
import { rulesFromData } from '../src/sim/rules';
import { describe, expect, it } from 'vitest';
import { eruptionStyle, FIGHT_TURNS, nextFightSpeed, pickTurns, secretAttackTiming } from '../src/render/feel';
import type { BoardEvent } from '../src/sim/board';
import type { FightEvent } from '../src/sim/fight';
import { fighterBox, fightLayout, teamDots, FIGHT2_TOP, FIGHT2_BOTTOM, FIGHT2_SLOT_H, cellAtPoint, cellCenter, exceedsDragThreshold, gridLayout, planAnimation, stepDurations, hybridParents, chainSquashBoost, CHAIN_BUDGET_MS, LAND_POP_MS, hatchTimings, worldWidthFor, boardLayout, rowCenterX, WORLD_H, FRAME_PAD, RIBBON_Y, RIBBON_PICTURE_H, STAR_TEXT_DX, STAR_TEXT_W, COIN_TEXT_DX, COIN_TEXT_W, fightPositions, fightBoardLayout, fightTimeline, projectileStyle, attackTiming, ATTACK_IMPACT_MAX_MS, fighterRadius, FIGHTER_PICTURE_PER_RADIUS, PROJECTILE_SCALE, PROJECTILE_MIN_D, projectileSize, shortNumber, tugShare, tugLayout, TUG_TEXT_W, TUG_TEXT_H, RIBBON_RIGHT, newlyFound, revealLayout, REVEAL_MAX, REVEAL_GROW_MS, REVEAL_BOUNCE_MS, REVEAL_SHRINK_MS, REVEAL_MS, levelScale, powerLook, type Rect } from '../src/render/feel';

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

  it('turns a champion event into a champion step and finds nothing new', () => {
    const events: BoardEvent[] = [{ type: 'champion', from: 2, to: 0, kind: 'fire', level: 10 }];
    expect(planAnimation(events)).toEqual([{ type: 'champion', from: 2, to: 0, kind: 'fire', level: 10 }]);
    expect(newlyFound(events, new Set())).toEqual([]);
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
  const sizes: [number, number][] = [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]];
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 1920, 2200, 2597, 2600, 2800]) {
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
        expect(l.gear.x + l.gear.w / 2).toBeLessThanOrEqual(w);
        expect(g.top).toBeGreaterThanOrEqual(170);
        // the tug-of-war and star total stay above the grid and inside the world
        expect(l.tug.shelf.x + l.tug.shelf.w / 2).toBeLessThanOrEqual(w);
        expect(l.tug.bar.y + l.tug.bar.h / 2).toBeLessThan(g.top);
        expect(l.starX).toBeGreaterThan(0);
        expect(l.starY).toBeLessThan(g.top);
      });
    }
  }
});

describe('boardLayout book button', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 1920, 2200, 2597, 2600, 2800]) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
      {
        it(`is clear of everything at ${cols}x${rows}, width ${w}`, () => {
          const l = boardLayout(w, cols, rows);
          const g = l.grid;
          expect(l.book.w).toBeGreaterThanOrEqual(110);
          expect(l.book.h).toBeGreaterThanOrEqual(110);
          expect(l.book.x + l.book.w / 2).toBeLessThanOrEqual(w);
          const star: Rect = { x: l.starX - 34 + (34 + STAR_TEXT_DX + STAR_TEXT_W) / 2, y: l.starY, w: 34 + STAR_TEXT_DX + STAR_TEXT_W, h: 68 };
          const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
          for (const r of [l.face, star, l.tug.hit, gridRect, l.sword, l.egg]) expect(overlap(l.book, r)).toBe(false);
          // the map button: big enough, inside the world, and clear of everything including the book
          expect(l.map.w).toBeGreaterThanOrEqual(110);
          expect(l.map.h).toBeGreaterThanOrEqual(110);
          expect(l.map.x + l.map.w / 2).toBeLessThanOrEqual(w);
          expect(l.map.y - l.map.h / 2).toBeGreaterThanOrEqual(0);
          for (const r of [l.face, star, l.book, l.tug.hit, gridRect, l.sword, l.egg]) expect(overlap(l.map, r)).toBe(false);
        });
      }
    }
  }
});

describe('boardLayout coin counter and jar', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 1920, 2200, 2597, 2600, 2800]) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
      it(`jar and coin counter are clear at ${cols}x${rows}, width ${w}`, () => {
        const l = boardLayout(w, cols, rows);
        const g = l.grid;
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        expect(l.jar.w).toBeGreaterThanOrEqual(180);
        expect(l.jar.h).toBeGreaterThanOrEqual(220);
        expect(l.jar.x - l.jar.w / 2).toBeGreaterThanOrEqual(0);
        expect(l.jar.x + l.jar.w / 2).toBeLessThanOrEqual(w);
        expect(l.jar.y - l.jar.h / 2).toBeGreaterThanOrEqual(g.top);
        expect(l.jar.y + l.jar.h / 2).toBeLessThanOrEqual(WORLD_H - 80);
        for (const r of [gridRect, l.egg, l.sword, l.nest]) expect(overlap(l.jar, r)).toBe(false);
        const star: Rect = { x: l.starX - 34 + (34 + STAR_TEXT_DX + STAR_TEXT_W) / 2, y: l.starY, w: 34 + STAR_TEXT_DX + STAR_TEXT_W, h: 68 };
        const coin: Rect = { x: l.coinX - 30 + (30 + COIN_TEXT_DX + COIN_TEXT_W) / 2, y: l.coinY, w: 30 + COIN_TEXT_DX + COIN_TEXT_W, h: 68 };
        for (const r of [l.face, star, l.book, l.map]) expect(overlap(coin, r)).toBe(false);
        expect(coin.x - coin.w / 2).toBeGreaterThanOrEqual(star.x + star.w / 2);
        expect(coin.x + coin.w / 2).toBeLessThanOrEqual(l.book.x - l.book.w / 2);
      });
    }
  }
});

describe('boardLayout size', () => {
  it('4x3 cells fill the height on wide worlds and are width-limited at 1600', () => {
    expect(boardLayout(2597, 4, 3).grid.cell).toBe(300);
    // The coin jar column and the friends' strip cost some width on narrow worlds.
    expect(boardLayout(1600, 4, 3).grid.cell).toBeGreaterThanOrEqual(200);
    expect(boardLayout(1600, 5, 5).grid.cell).toBeGreaterThanOrEqual(110);
    // The egg shares the right column with the sword and its nest, so it is shorter than the old 450.
    expect(boardLayout(2597, 4, 3).egg.h).toBe(377);
  });
});

describe('boardLayout bottom margin', () => {
  it('the grid, sword and egg end at least 80 units above the world bottom', () => {
    for (let w = 1600; w <= 2800; w += 100) {
      for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
        const l = boardLayout(w, cols, rows);
        expect(l.grid.top + l.grid.cell * rows).toBeLessThanOrEqual(WORLD_H - 80);
        expect(l.egg.y + l.egg.h / 2).toBeLessThanOrEqual(WORLD_H - 80);
        expect(l.nest.y + l.nest.h / 2).toBeLessThanOrEqual(WORLD_H - 80);
        expect(l.nest.y - l.nest.h / 2).toBeGreaterThan(l.sword.y + l.sword.h / 2 - 1);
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
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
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
        const enemies: Rect = l.tug.hit;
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

describe('boardLayout tug-of-war', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (let w = 1600; w <= 2800; w += 200) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
      it(`fits and is clear of the ribbon, grid and column at ${w}, ${cols}x${rows}`, () => {
        const l = boardLayout(w, cols, rows);
        const t = l.tug;
        const g = l.grid;
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        const starRect: Rect = { x: l.starX + 90, y: l.starY, w: 34 * 2 + 50 + 170, h: 68 };
        // the whole bar is the tap target: at least 110 tall, inside the world, right of the ribbon
        expect(t.hit.h).toBeGreaterThanOrEqual(110);
        expect(t.hit.x - t.hit.w / 2).toBeGreaterThanOrEqual(RIBBON_RIGHT);
        expect(t.hit.x + t.hit.w / 2).toBeLessThanOrEqual(w);
        expect(t.shelf.x - t.shelf.w / 2).toBeGreaterThanOrEqual(RIBBON_RIGHT);
        expect(t.bar.h).toBeGreaterThanOrEqual(40);
        expect(t.bar.w).toBeGreaterThanOrEqual(110);
        for (const r of [l.face, l.book, l.map, starRect, gridRect, l.sword, l.egg, l.jar]) expect(overlap(t.hit, r)).toBe(false);
        // pieces run left to right without touching, all inside the shelf
        const left = (r: Rect): number => r.x - r.w / 2;
        const right = (r: Rect): number => r.x + r.w / 2;
        expect(right(t.sword)).toBeLessThanOrEqual(left(t.mineFist));
        expect(t.mineText.x).toBeGreaterThanOrEqual(right(t.mineFist));
        expect(t.mineText.x + TUG_TEXT_W).toBeLessThanOrEqual(left(t.bar));
        expect(right(t.bar)).toBeLessThanOrEqual(left(t.enemyFist));
        expect(right(t.enemyFist)).toBeLessThanOrEqual(t.enemyText.x);
        expect(t.enemyText.x + TUG_TEXT_W).toBeLessThanOrEqual(right(t.shelf));
        expect(left(t.sword)).toBeGreaterThanOrEqual(left(t.shelf));
      });
    }
  }
  it('keeps the bar at least 260 wide at 1600 with 4-character numbers on both sides', () => {
    const t = tugLayout(1600, TUG_TEXT_W, TUG_TEXT_W);
    expect(t.bar.w).toBeGreaterThanOrEqual(260);
    expect(tugLayout(1600, 44, 44).bar.w).toBeGreaterThanOrEqual(300);
    expect(t.shelf.x - t.shelf.w / 2).toBeGreaterThanOrEqual(RIBBON_RIGHT + 12);
  });
  it('is the same shape at 1600 and 2597 but wider on the wide world', () => {
    expect(tugLayout(2597).bar.w).toBeGreaterThan(tugLayout(1600).bar.w);
  });
});

describe('shortNumber', () => {
  it('shows whole numbers below 1000', () => {
    expect(shortNumber(0)).toBe('0');
    expect(shortNumber(7)).toBe('7');
    expect(shortNumber(999)).toBe('999');
    expect(shortNumber(12.9)).toBe('12');
  });
  it('uses k, M, B with at most 3 digits before the letter', () => {
    expect(shortNumber(1000)).toBe('1k');
    expect(shortNumber(1234)).toBe('1.2k');
    expect(shortNumber(12345)).toBe('12k');
    expect(shortNumber(123456)).toBe('123k');
    expect(shortNumber(999999)).toBe('999k');
    expect(shortNumber(1_200_000)).toBe('1.2M');
    expect(shortNumber(12_000_000)).toBe('12M');
    expect(shortNumber(120_000_000)).toBe('120M');
    expect(shortNumber(1_500_000_000)).toBe('1.5B');
  });
  it('treats bad numbers as 0', () => {
    expect(shortNumber(NaN)).toBe('0');
    expect(shortNumber(-5)).toBe('0');
  });
});

describe('tugShare', () => {
  it('is mine over the total', () => {
    expect(tugShare(1, 1)).toBe(0.5);
    expect(tugShare(30, 10)).toBeCloseTo(0.75);
  });
  it('always leaves both colours showing', () => {
    expect(tugShare(0, 100)).toBe(0.08);
    expect(tugShare(1e9, 1)).toBe(0.92);
    expect(tugShare(0, 0)).toBe(0.5);
  });
});

describe('projectile size', () => {
  it('is 1.5x bigger, never below 66 world units', () => {
    expect(PROJECTILE_SCALE).toBe(1.5);
    expect(PROJECTILE_MIN_D).toBe(66);
    expect(projectileSize(1)).toBe(66);
    expect(projectileSize(100)).toBeCloseTo(105 * 1.5);
    expect(projectileSize(1, true)).toBeCloseTo(99);
    expect(projectileSize(1, false, true)).toBeCloseTo(66 * 1.4);
  });
});

describe('fightTimeline', () => {
  const hit = (tick: number, side: 'player' | 'enemy', from: number, to: number): FightEvent => ({ type: 'hit', tick, side, from, to, damage: 1, strong: false });
  const down = (tick: number, side: 'player' | 'enemy', index: number): FightEvent => ({ type: 'down', tick, side, index });
  it('a 1-tick fight takes at least 4 s, alternates sides and puts the down after the hits', () => {
    const events: FightEvent[] = [];
    for (let i = 0; i < 12; i++) events.push(hit(1, 'player', i, 0));
    events.push(hit(1, 'enemy', 0, 0));
    events.push(down(1, 'enemy', 0));
    const t = fightTimeline(events, 1);
    expect(t.totalMs).toBeGreaterThanOrEqual(4000);
    const hits = t.steps.filter((s) => s.event.type === 'hit');
    expect(hits.length).toBe(13);
    expect(hits.slice(0, 4).map((s) => (s.event as { side: string }).side)).toEqual(['player', 'enemy', 'player', 'player']);
    const times = hits.map((s) => s.atMs);
    expect(new Set(times).size).toBe(13); // one at a time
    expect(hits[0]!.atMs).toBeGreaterThanOrEqual(t.introMs);
    const d = t.steps.find((s) => s.event.type === 'down')!;
    expect(d.atMs).toBeGreaterThanOrEqual(Math.max(...times));
    expect(t.totalMs).toBeGreaterThan(d.atMs);
  });
  it('a tiny fight is padded to 4 s with a longer face-off', () => {
    const t = fightTimeline([hit(1, 'player', 0, 0), down(1, 'enemy', 0)], 1);
    expect(t.totalMs).toBe(4000);
    expect(t.steps.length).toBe(2);
    expect(t.steps[0]!.atMs).toBe(t.introMs);
    expect(t.steps[1]!.event.type).toBe('down');
  });
  it('lopsided fight: the enemy goes down right after the first hit that empties it, overkill is dropped', () => {
    const events: FightEvent[] = [];
    for (let i = 0; i < 12; i++) events.push({ ...(hit(1, 'player', i, 0) as object), damage: 10 } as FightEvent);
    events.push(hit(1, 'enemy', 0, 0));
    events.push(down(1, 'enemy', 0));
    const t = fightTimeline(events, 1, { player: Array(12).fill(100), enemy: [5] });
    const sides = t.steps.filter((s) => s.event.type === 'hit').map((s) => (s.event as { side: string }).side);
    expect(sides).toEqual(['player']); // the enemy was emptied before its own hit
    expect(t.steps[1]!.event.type).toBe('down');
    expect(t.totalMs).toBeGreaterThanOrEqual(4000);
  });
  it('the enemy hit shown when it came before the knockout; survivors stay up', () => {
    const e: FightEvent[] = [
      { type: 'hit', tick: 1, side: 'player', from: 0, to: 0, damage: 4, strong: false },
      { type: 'hit', tick: 1, side: 'enemy', from: 0, to: 0, damage: 4, strong: false },
      { type: 'hit', tick: 1, side: 'player', from: 1, to: 0, damage: 4, strong: false },
      down(1, 'enemy', 0),
    ];
    const t = fightTimeline(e, 1, { player: [100, 100], enemy: [10] });
    expect(t.steps.map((s) => (s.event.type === 'hit' ? s.event.side : 'down'))).toEqual(['player', 'enemy', 'player', 'down']);
    expect(t.steps.some((s) => s.event.type === 'down' && s.event.side === 'player')).toBe(false);
  });
  it('a long fight with many hits shows about 40 attacks, one at a time, a second or so each, in tick order', () => {
    const events: FightEvent[] = [];
    for (let tick = 1; tick <= 20; tick++) {
      for (let i = 0; i < 8; i++) events.push(hit(tick, 'player', i, i % 3), hit(tick, 'enemy', i % 4, i));
    }
    const t = fightTimeline(events, 20);
    expect(t.totalMs).toBeLessThanOrEqual(50000);
    expect(t.attackMs).toBeGreaterThanOrEqual(1000);
    expect(new Set(t.steps.map((s) => s.atMs)).size).toBe(t.steps.length);
    const ticks = t.steps.map((s) => s.event.tick);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
    expect(t.steps.length).toBe(FIGHT_TURNS);
  });
  it('the hits left out are added to the next shown one on the same target, so nobody loses health without a shot', () => {
    const events: FightEvent[] = [];
    for (let tick = 1; tick <= 30; tick++) for (let i = 0; i < 12; i++) events.push(hit(tick, 'player', i, 0));
    events.push(down(30, 'enemy', 0));
    const t = fightTimeline(events, 30, { player: [], enemy: [360] });
    const shown = t.steps.filter((s) => s.event.type === 'hit').map((s) => (s.event as { damage: number }).damage);
    expect(shown.length).toBe(FIGHT_TURNS);
    expect(shown.reduce((a, b) => a + b, 0)).toBe(360);
    expect(t.steps[t.steps.length - 1]!.event.type).toBe('down');
  });
  it('a knockout comes after the shot that causes it has landed, and before the result', () => {
    const t = fightTimeline([hit(1, 'player', 0, 0), down(1, 'enemy', 0)], 1);
    expect(t.steps[1]!.atMs - t.steps[0]!.atMs).toBeGreaterThan(ATTACK_IMPACT_MAX_MS);
    expect(t.totalMs).toBeGreaterThan(t.steps[1]!.atMs);
  });
  it('picks the needed attacks and fills the biggest gaps', () => {
    expect(pickTurns(5, [4])).toEqual([0, 1, 2, 3, 4]);
    expect(pickTurns(0, [])).toEqual([]);
    const picked = pickTurns(400, [10, 399]);
    expect(picked).toHaveLength(FIGHT_TURNS);
    expect(picked).toEqual([...new Set(picked)].sort((a, b) => a - b));
    expect(picked).toEqual(expect.arrayContaining([10, 399]));
    expect(Math.max(...picked.map((p, i) => p - (picked[i - 1] ?? -1)))).toBeLessThan(25);
    expect(pickTurns(900, Array.from({ length: 80 }, (_, i) => i * 11))).toHaveLength(100);
  });
  it('the speed button goes 1x, 2x, 3x and around', () => {
    expect([1, 2, 3].map(nextFightSpeed)).toEqual([2, 3, 1]);
  });
  it('no events is just the intro and the result', () => {
    const t = fightTimeline([], 1);
    expect(t.steps).toEqual([]);
    expect(t.totalMs).toBeGreaterThan(t.introMs);
    expect(t.totalMs).toBeLessThan(4000);
  });
  it('orders events by tick even when given out of order', () => {
    const t = fightTimeline([hit(2, 'player', 0, 0), hit(1, 'enemy', 0, 0)], 2);
    expect(t.steps.map((s) => s.event.tick)).toEqual([1, 2]);
  });
});

describe('fighter spacing', () => {
  for (const [grow, label] of [[1, 'player'], [1.15, 'enemy'], [1.5, 'boss']] as [number, string][]) {
    for (const w of [1600, 2425, 2800]) {
      for (const count of [1, 2, 3, 5, 12, 25]) {
        it(`${label}: ${count} fighters never overlap at width ${w}`, () => {
          const side = Math.min(w * 0.4, 900);
          const { cell, points } = fightPositions(count, { x: 0, y: 190, w: side, h: 900 }, label === 'player' ? 230 : 330);
          const r = fighterRadius(cell, grow);
          const pic = r * FIGHTER_PICTURE_PER_RADIUS;
          expect(r).toBeGreaterThan(20);
          for (let i = 0; i < count; i++) {
            for (let j = i + 1; j < count; j++) {
              const dx = Math.abs(points[i]!.x - points[j]!.x);
              const dy = Math.abs(points[i]!.y - points[j]!.y);
              // pictures (squares) and hp bars (2r wide) do not touch, with a gap
              expect(Math.max(dx - pic, dy - (pic + 40))).toBeGreaterThanOrEqual(8);
            }
          }
        });
      }
    }
  }
});

describe('newlyFound', () => {
  const hatch = (index: number, kind: string, level: number): BoardEvent => ({ type: 'hatch', index, kind, level, lucky: false });

  it('collapses duplicates within one action', () => {
    const r = newlyFound([hatch(0, 'fire', 1), hatch(1, 'fire', 1), hatch(2, 'fire', 1)], new Set());
    expect(r).toEqual([{ kind: 'fire', level: 1, index: 0 }]);
  });

  it('leaves out creatures already found', () => {
    const r = newlyFound([hatch(0, 'fire', 1), hatch(1, 'water', 1)], new Set(['fire:1']));
    expect(r).toEqual([{ kind: 'water', level: 1, index: 1 }]);
  });

  it('follows event order and uses the landing cell for merges and mixes', () => {
    const events: BoardEvent[] = [
      { type: 'merge', from: 3, to: 4, kind: 'fire', level: 2, chain: false },
      { type: 'mix', from: 5, to: 6, a: 'fire', b: 'water', kind: 'steam', level: 2 },
      { type: 'merge', from: 4, to: 7, kind: 'fire', level: 3, chain: true },
    ];
    expect(newlyFound(events, new Set())).toEqual([
      { kind: 'fire', level: 2, index: 4 },
      { kind: 'steam', level: 2, index: 6 },
      { kind: 'fire', level: 3, index: 7 },
    ]);
  });

  it('ignores a rescue that only cleared a cell, but counts one that changed a creature', () => {
    const cleared: BoardEvent = { type: 'rescue', index: 2, kind: 'air', level: 4, cleared: true };
    const changed: BoardEvent = { type: 'rescue', index: 2, kind: 'air', level: 4, cleared: false };
    expect(newlyFound([cleared], new Set())).toEqual([]);
    expect(newlyFound([changed], new Set())).toEqual([{ kind: 'air', level: 4, index: 2 }]);
  });

  it('does not change the found set', () => {
    const found = new Set<string>();
    newlyFound([hatch(0, 'fire', 1)], found);
    expect(found.size).toBe(0);
  });
});

describe('revealLayout and timing', () => {
  it('centers one creature', () => {
    const r = revealLayout(1, 1600, 1200);
    expect(r.points).toEqual([{ x: 800, y: 600 }]);
    expect(r.size).toBeGreaterThan(300);
  });

  it('puts several in a centered row that fits the screen, capped at 6', () => {
    const r = revealLayout(9, 1600, 1200);
    expect(r.points).toHaveLength(REVEAL_MAX);
    const first = r.points[0]!.x - r.size / 2;
    const last = r.points[REVEAL_MAX - 1]!.x + r.size / 2;
    expect(first).toBeGreaterThanOrEqual(0);
    expect(last).toBeLessThanOrEqual(1600);
    expect(first + last).toBeCloseTo(1600, 0);
  });

  it('shrinks as more are shown and handles zero', () => {
    expect(revealLayout(6, 1600, 1200).size).toBeLessThan(revealLayout(2, 1600, 1200).size);
    expect(revealLayout(0, 1600, 1200).points).toEqual([]);
  });

  it('fits in the time limit', () => {
    expect(REVEAL_GROW_MS + REVEAL_BOUNCE_MS + REVEAL_SHRINK_MS).toBeLessThanOrEqual(REVEAL_MS);
  });
});

describe('fight boards', () => {
  const boards: [number, number][] = [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]];
  for (const w of [1600, 2000, 2425, 2800]) {
    for (const [cols, rows] of boards) {
      it(`${cols}x${rows} against ${cols}x${rows} at width ${w}: inside the screen, apart, and no fighter touches another`, () => {
        const { player, enemy } = fightBoardLayout(w, cols, rows);
        expect(player.cell).toBe(enemy.cell);
        for (const g of [player, enemy]) {
          expect(g.left).toBeGreaterThanOrEqual(0);
          expect(g.left + g.cell * cols).toBeLessThanOrEqual(w);
          expect(g.top).toBeGreaterThanOrEqual(190);
          expect(g.top + g.cell * rows).toBeLessThanOrEqual(1090);
        }
        expect(enemy.left - (player.left + player.cell * cols)).toBeGreaterThanOrEqual(100);
        for (const [grow, label] of [[1, 'normal'], [1.3, 'boss']] as [number, string][]) {
          const r = fighterRadius(player.cell, grow);
          const pic = r * FIGHTER_PICTURE_PER_RADIUS;
          expect(r, label).toBeGreaterThan(20);
          // a fighter plus its hp bar stays inside its own cell, so neighbors (a cell apart) never overlap
          expect(pic + 40, label).toBeLessThanOrEqual(player.cell);
          expect(pic, label).toBeLessThanOrEqual(player.cell);
        }
      });
    }
  }
  it('cell centers of the two boards mirror each other and the player pieces keep their cells', () => {
    const { player, enemy } = fightBoardLayout(2000, 5, 5);
    const a = cellCenter(player, 7);
    const b = cellCenter(enemy, 7);
    expect(a.y).toBe(b.y);
    expect(b.x).toBeGreaterThan(a.x);
  });
});

describe('25 against 25 fight playback', () => {
  const rules = rulesFromData(loadGameData());
  it('shows every knockout, takes under a minute at normal speed and under 20 seconds at 3x', () => {
    const board = createBoard(5, 5);
    board.cells = board.cells.map((_, i) => ({ kind: ['fire', 'water', 'earth', 'air', 'fire'][i % 5]!, level: 3 + (i % 5) }));
    for (const level of [14, 20, 25, 30]) {
      const fight = simulateFight(board, level, mulberry32(level), rules);
      const hp = {
        player: board.cells.map((c) => creaturePower(c!.kind, c!.level, rules) * rules.fight.fightSeconds),
        enemy: enemyTeamFor(level, rules).enemies.map((e) => e.power * rules.fight.fightSeconds),
      };
      const t = fightTimeline(fight.events, fight.ticks, hp);
      expect(t.totalMs).toBeLessThanOrEqual(60000);
      expect(t.attackMs).toBeGreaterThanOrEqual(700);
      const downs = (list: FightEvent[]): string[] => list.flatMap((e) => (e.type === 'down' ? [`${e.side}${e.index}`] : [])).sort();
      expect(downs(t.steps.map((s) => s.event))).toEqual(downs(fight.events));
      for (const step of t.steps) expect(step.atMs).toBeLessThanOrEqual(t.totalMs);
    }
  });
});

describe('levelScale', () => {
  it('runs 0.72 at level 1 to 1.12 at level 10 in a straight line', () => {
    expect(levelScale(1)).toBeCloseTo(0.72, 6);
    expect(levelScale(10)).toBeCloseTo(1.12, 6);
    const step = levelScale(2) - levelScale(1);
    for (let l = 2; l <= 10; l++) expect(levelScale(l) - levelScale(l - 1)).toBeCloseTo(step, 6);
  });

  it('clamps odd levels', () => {
    expect(levelScale(0)).toBeCloseTo(0.72, 6);
    expect(levelScale(99)).toBeCloseTo(1.12, 6);
    expect(levelScale(NaN)).toBeCloseTo(0.72, 6);
  });
});

describe('powerLook', () => {
  it('has nothing below level 5', () => {
    for (let l = 1; l <= 4; l++) expect(powerLook(l)).toEqual({ glow: false, sparkles: 0, ring: false, badgeScale: 1 });
  });

  it('glows at 5-7, adds 3 sparkles at 8-9, gold ring and bigger badge at 10', () => {
    for (const l of [5, 6, 7]) expect(powerLook(l)).toEqual({ glow: true, sparkles: 0, ring: false, badgeScale: 1 });
    for (const l of [8, 9]) expect(powerLook(l)).toEqual({ glow: true, sparkles: 3, ring: false, badgeScale: 1 });
    const top = powerLook(10);
    expect(top.glow && top.ring && top.sparkles === 3).toBe(true);
    expect(top.badgeScale).toBeGreaterThan(1);
  });
});

describe('painted fight layout', () => {
  for (const w of [1600, 2000, 2597, 2800]) {
    for (const [np, ne] of [[1, 1], [3, 3], [6, 6], [12, 12], [25, 25], [20, 4], [2, 9]] as [number, number][]) {
      it(`${np} v ${ne} at width ${w}: on screen, no overlap, sides apart`, () => {
        const l = fightLayout(w, np, ne);
        expect(l.s).toBeGreaterThanOrEqual(100);
        for (const [side, n] of [[l.player, np], [l.enemy, ne]] as const) {
          expect(side.points.length).toBe(n);
          for (const p of side.points) {
            expect(p.x - l.s / 2).toBeGreaterThanOrEqual(0);
            expect(p.x + l.s / 2).toBeLessThanOrEqual(w);
            expect(p.y).toBeLessThanOrEqual(FIGHT2_BOTTOM + 0.5);
            expect(p.y - l.s * FIGHT2_SLOT_H).toBeGreaterThanOrEqual(FIGHT2_TOP - 0.5);
          }
          for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
              const a = side.points[i]!;
              const b = side.points[j]!;
              const apart = Math.abs(a.x - b.x) >= l.s - 0.5 || Math.abs(a.y - b.y) >= l.s * FIGHT2_SLOT_H - 0.5;
              expect(apart).toBe(true);
            }
          }
        }
        const pRight = Math.max(...l.player.points.map((p) => p.x)) + l.s / 2;
        const eLeft = Math.min(...l.enemy.points.map((p) => p.x)) - l.s / 2;
        expect(pRight).toBeLessThanOrEqual(w / 2);
        expect(eLeft).toBeGreaterThanOrEqual(w / 2);
      });
    }
  }
  it('is large with 6 a side and bigger with fewer', () => {
    expect(fightLayout(1600, 6, 6).s).toBeGreaterThanOrEqual(200);
    expect(fightLayout(1600, 2, 2).s).toBeGreaterThan(fightLayout(1600, 6, 6).s);
    expect(fightLayout(1600, 6, 6).s).toBeGreaterThan(fightLayout(1600, 25, 25).s);
  });
});

describe('team dots', () => {
  it('one dot per creature up to 10', () => {
    expect(teamDots(6, 4)).toEqual({ total: 6, lit: 4 });
    expect(teamDots(10, 0)).toEqual({ total: 10, lit: 0 });
  });
  it('scales down past 10 and keeps one lit while anyone stands', () => {
    expect(teamDots(25, 25)).toEqual({ total: 10, lit: 10 });
    expect(teamDots(25, 1).lit).toBe(1);
    expect(teamDots(25, 0).lit).toBe(0);
    expect(teamDots(0, 0)).toEqual({ total: 0, lit: 0 });
  });
});

describe('fighter slot stack', () => {
  for (const s of [110, 150, 240, 300]) {
    for (const side of ['player', 'enemy'] as const) {
      for (const [level, boss, champion] of [[1, false, false], [4, false, false], [7, false, false], [9, false, false], [10, false, false], [3, true, false], [10, false, true]] as [number, boolean, boolean][]) {
        it(`${side} level ${level}${boss ? ' boss' : ''}${champion ? ' champion' : ''} at slot ${s}: crown, bar, creature and stand stay above the slot below`, () => {
          const b = fighterBox(s, level, side, boss, champion);
          // bottom to top: stand, feet on its top face, picture, crown room, bar
          expect(b.feetUp).toBeGreaterThan(0);
          expect(b.feetUp).toBeLessThan(b.standH);
          expect(b.pictureTopUp).toBeGreaterThan(b.feetUp);
          expect(b.crownTopUp).toBeGreaterThanOrEqual(b.pictureTopUp);
          expect(b.barBottomUp).toBeGreaterThanOrEqual(b.crownTopUp);
          expect(b.barTopUp).toBeLessThanOrEqual(FIGHT2_SLOT_H * s + 0.001);
          expect(b.pictureW).toBeGreaterThanOrEqual(s * 0.7 - 0.001);
          expect(b.pictureW).toBeLessThanOrEqual(s + 0.001);
          expect(b.standW).toBeCloseTo(b.pictureW * 0.9, 5);
        });
      }
    }
  }
});

describe('projectileStyle', () => {
  const data = loadGameData();
  it('every element and every mix has its own style (not the star fallback)', () => {
    for (const e of data.elements.elements) expect(projectileStyle(e.id).shape, e.id).not.toBe('star');
    for (const m of data.mixes.mixes) expect(projectileStyle(m.result).shape, m.result).not.toBe('star');
  });
  it('an unknown kind uses its recipe parent, else a white star', () => {
    expect(projectileStyle('mystery', ['water', 'earth'])).toBe(projectileStyle('water'));
    expect(projectileStyle('mystery').shape).toBe('star');
  });
  it('attack timing: flight 400-600 ms, impact after a 320 ms wind-up', () => {
    expect(attackTiming(0).flightMs).toBe(400);
    expect(attackTiming(5000).flightMs).toBe(600);
    expect(attackTiming(800).impactMs).toBe(320 + 480);
    expect(attackTiming(5000, true).flightMs).toBeLessThan(400);
    expect(attackTiming(5000).impactMs).toBeLessThanOrEqual(ATTACK_IMPACT_MAX_MS);
  });
});

describe('boardLayout shop button', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (const w of [1600, 1727, 1920, 2200, 2597, 2600, 2800]) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
      it(`is big enough and clear of everything at ${cols}x${rows}, width ${w}`, () => {
        const l = boardLayout(w, cols, rows);
        const g = l.grid;
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        const star: Rect = { x: l.starX - 34 + (34 + STAR_TEXT_DX + STAR_TEXT_W) / 2, y: l.starY, w: 34 + STAR_TEXT_DX + STAR_TEXT_W, h: 68 };
        expect(l.shop.w).toBeGreaterThanOrEqual(110);
        expect(l.shop.h).toBeGreaterThanOrEqual(110);
        expect(l.shop.x - l.shop.w / 2).toBeGreaterThanOrEqual(0);
        expect(l.shop.x + l.shop.w / 2).toBeLessThanOrEqual(w);
        expect(l.shop.y - l.shop.h / 2).toBeGreaterThanOrEqual(l.tug.shelf.y + l.tug.shelf.h / 2);
        expect(l.shop.y + l.shop.h / 2).toBeLessThanOrEqual(l.jar.y - l.jar.h / 2);
        for (const r of [l.face, star, l.book, l.map, l.tug.hit, l.tug.shelf, gridRect, l.sword, l.egg, l.nest, l.jar]) expect(overlap(l.shop, r)).toBe(false);
      });
    }
  }
  it('sits in the jar column above the jar at 1600 and 2597 (4x3)', () => {
    for (const w of [1600, 2597]) {
      const l = boardLayout(w, 4, 3);
      expect(l.shop.x).toBe(l.jar.x);
      expect(l.shop.y).toBeLessThan(l.jar.y);
    }
  });
});

describe('tug-of-war sits inside the shelf tray', () => {
  const inside = (r: Rect, inner: Rect): boolean =>
    r.x - r.w / 2 >= inner.x - inner.w / 2 - 0.01 && r.x + r.w / 2 <= inner.x + inner.w / 2 + 0.01 && r.y - r.h / 2 >= inner.y - inner.h / 2 - 0.01 && r.y + r.h / 2 <= inner.y + inner.h / 2 + 0.01;
  for (const w of [1600, 2597]) {
    it(`every tug element is inside the shelf's inner rect, centred on its centre line, at width ${w}`, () => {
      const t = tugLayout(w);
      const text = (p: { x: number; y: number }): Rect => ({ x: p.x + TUG_TEXT_W / 2, y: p.y, w: TUG_TEXT_W, h: TUG_TEXT_H });
      const parts: Rect[] = [t.mineFist, text(t.mineText), t.bar, t.enemyFist, text(t.enemyText)];
      for (const r of parts) {
        expect(inside(r, t.inner)).toBe(true);
        expect(r.y).toBeCloseTo(t.inner.y, 0);
      }
      // the shelf's own inner rect is inside the shelf
      expect(inside(t.inner, t.shelf)).toBe(true);
    });
  }
});

describe('boardLayout settings gear', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  for (let w = 1600; w <= 2800; w += 100) {
    for (const [cols, rows] of [[4, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7]] as [number, number][]) {
      it(`gear is big, above the shop and clear of everything at ${cols}x${rows}, width ${w}`, () => {
        const l = boardLayout(w, cols, rows);
        const g = l.grid;
        expect(l.gear.w).toBeGreaterThanOrEqual(110);
        expect(l.gear.h).toBeGreaterThanOrEqual(110);
        expect(l.gear.x + l.gear.w / 2).toBeLessThanOrEqual(w);
        expect(l.gear.y + l.gear.h / 2).toBeLessThanOrEqual(l.shop.y - l.shop.h / 2);
        expect(l.gear.y - l.gear.h / 2).toBeGreaterThanOrEqual(l.tug.shelf.y + l.tug.shelf.h / 2);
        expect(l.gear.x - l.gear.w / 2).toBeGreaterThanOrEqual(0);
        const gridRect: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols, h: g.cell * rows };
        for (const r of [gridRect, l.jar, l.shop, l.egg, l.nest, l.sword, l.face, l.book, l.map, l.tug.hit]) expect(overlap(l.gear, r)).toBe(false);
      });
    }
  }
});

describe('secret monster attacks', () => {
  const data = loadGameData();
  const hit = (tick: number, side: 'player' | 'enemy', from: number, to: number, damage = 1): FightEvent => ({ type: 'hit', tick, side, from, to, damage, strong: false });
  const isVolley = (side: 'player' | 'enemy', from: number): boolean => side === 'player' && from === 0;

  it('gives each form its own eruption', () => {
    const ids = [...data.secret.forms.map((f) => f.id), data.secret.finale.id];
    expect(ids.map(eruptionStyle)).toEqual(['geyser', 'wave', 'lightning', 'vines', 'mist', 'crystals']);
  });
  it('the sped-up roar releases and the boulder lands inside the normal impact window', () => {
    const t = secretAttackTiming(2, 6);
    expect(t.rate).toBeGreaterThan(1);
    expect((2 * 1000) / 6 / t.rate).toBeCloseTo(t.releaseMs);
    expect(t.impactMs).toBe(t.releaseMs + t.flightMs);
    expect(t.impactMs).toBeLessThanOrEqual(ATTACK_IMPACT_MAX_MS);
  });
  it('one attack is one step holding all its hits, taking one slot', () => {
    const events = [hit(1, 'player', 0, 0), hit(1, 'player', 0, 1), hit(1, 'player', 0, 2), hit(1, 'player', 1, 0), hit(1, 'enemy', 0, 0), hit(2, 'player', 0, 1)];
    const t = fightTimeline(events, 2, undefined, isVolley);
    expect(t.steps.length).toBe(4);
    expect(t.steps[0]!.volley?.map((h) => h.to)).toEqual([0, 1, 2]);
    expect(t.steps[3]!.volley?.map((h) => h.to)).toEqual([1]);
    expect(t.steps.filter((s) => s.volley).length).toBe(2);
    expect(new Set(t.steps.map((s) => s.atMs)).size).toBe(4);
  });
  it('knocks out everyone a volley empties, after it, and drops the fallen from later volleys', () => {
    const events: FightEvent[] = [hit(1, 'player', 0, 0, 10), hit(1, 'player', 0, 1, 10), { type: 'down', tick: 1, side: 'enemy', index: 0 }, hit(2, 'player', 0, 0, 10), hit(2, 'player', 0, 1, 10), { type: 'down', tick: 2, side: 'enemy', index: 1 }];
    const t = fightTimeline(events, 2, { player: [100], enemy: [10, 20] }, isVolley);
    expect(t.steps.map((s) => (s.event.type === 'down' ? `down${s.event.index}` : s.volley!.map((h) => h.to).join('')))).toEqual(['01', 'down0', '1', 'down1']);
  });
  it('a fight with no secret is exactly as before', () => {
    const events = [hit(1, 'player', 1, 0), hit(1, 'player', 1, 1), hit(1, 'enemy', 0, 1)];
    expect(fightTimeline(events, 1, undefined, isVolley)).toEqual(fightTimeline(events, 1));
  });
});

describe('the 6x6 and 7x7 boards at 4:3, 16:10 and 19.5:9', () => {
  const widths = [worldWidthFor(1024, 768), worldWidthFor(1280, 800), worldWidthFor(2532, 1170)];
  it('have these cell sizes, never under 110', () => {
    expect(widths).toEqual([1600, 1920, 2597]);
    expect(widths.map((w) => boardLayout(w, 6, 6).grid.cell)).toEqual([150, 150, 150]);
    expect(widths.map((w) => boardLayout(w, 7, 7).grid.cell)).toEqual([129, 129, 129]);
  });
  it('fit a 36 and a 49 fight on screen, with heart bars at least 40 world units wide', () => {
    for (const w of widths) {
      for (const n of [36, 49]) {
        const l = fightLayout(w, n, n);
        expect(l.s * 0.74).toBeGreaterThanOrEqual(40);
        for (const side of [l.player, l.enemy]) {
          expect(side.points).toHaveLength(n);
          for (const p of side.points) {
            expect(p.x - l.s / 2).toBeGreaterThanOrEqual(0);
            expect(p.x + l.s / 2).toBeLessThanOrEqual(w);
            expect(p.y - l.s * FIGHT2_SLOT_H).toBeGreaterThanOrEqual(FIGHT2_TOP - 0.001);
            expect(p.y).toBeLessThanOrEqual(FIGHT2_BOTTOM + 0.001);
          }
        }
      }
    }
  });
  it('a 49 against 49 fight takes under a minute', () => {
    const events: FightEvent[] = [];
    for (let tick = 1; tick <= 20; tick++) for (let i = 0; i < 49; i++) for (const side of ['player', 'enemy'] as const) events.push({ type: 'hit', tick, side, from: i, to: i, damage: 1, strong: false });
    expect(fightTimeline(events, 20).totalMs).toBeLessThanOrEqual(60000);
    expect(hatchTimings(49).at(-1)!.end).toBeLessThan(1500);
  });
});

describe('boardLayout friends strip', () => {
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
  it('has three big friends left of the frame, clear of everything, at every width and grid', () => {
    const problems: string[] = [];
    for (let w = 1600; w <= 2800; w += 1) {
      for (let cols = 4; cols <= 7; cols++) {
        for (let rows = Math.max(3, cols - 1); rows <= 7; rows++) {
          const l = boardLayout(w, cols, rows);
          const g = l.grid;
          const name = `${w} ${cols}x${rows}`;
          if (l.friends.length !== 3) problems.push(`${name} ${l.friends.length} friends`);
          if (g.cell < 110) problems.push(`${name} cell ${g.cell}`);
          const frame: Rect = { x: g.left + (g.cell * cols) / 2, y: g.top + (g.cell * rows) / 2, w: g.cell * cols + 2 * FRAME_PAD, h: g.cell * rows + 2 * FRAME_PAD };
          const ribbon: Rect = { x: RIBBON_RIGHT / 2, y: RIBBON_Y, w: RIBBON_RIGHT, h: RIBBON_PICTURE_H };
          l.friends.forEach((f, i) => {
            if (f.w < 160 || f.w > 180 || f.h < 150) problems.push(`${name} friend ${f.w}x${f.h}`);
            if (f.x - f.w / 2 < 8 || f.x + f.w / 2 > frame.x - frame.w / 2 || f.y + f.h / 2 > WORLD_H - 60) problems.push(`${name} friend ${i} off at ${f.x},${f.y}`);
            const others = { frame, ribbon, egg: l.egg, nest: l.nest, sword: l.sword, pot: l.jar, stall: l.shop, gear: l.gear, gift: l.gift, shelf: l.tug.shelf };
            for (const [key, o] of Object.entries(others)) if (overlap(f, o)) problems.push(`${name} friend ${i} covers ${key}`);
            if (i > 0 && overlap(f, l.friends[i - 1]!)) problems.push(`${name} friends ${i} overlap`);
          });
          if (l.jar.x + l.jar.w / 2 > w) problems.push(`${name} pot off`);
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
  });
});
