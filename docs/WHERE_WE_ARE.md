# Where Sprout & Spark is

Version 0.0.001. A map of what exists. The rules are in `docs/GAME_SPEC.md`; the order of work is the beads (`bd ready`).

## What you can play

`npm run dev`, then open http://localhost:5173/sprout-and-spark/. A cream screen with a grid of 4 x 3 empty cells and a big egg on the right. Tap the egg: the first empty cell fills with a colored circle (orange fire, blue water, green earth, lavender air) with its level inside. Lucky ones have a gold ring. Tap a glowing creature: its nearest match hops over and they merge one level up (no automatic chains), and different elements at the same level mix into a hybrid (brown, grey, yellow and so on). Everything is placeholder art. There is no sound, no save, no fight, no map and no book yet.

## What is built

| Piece | Where | State |
|---|---|---|
| Project scaffold (Phaser 4, TS strict, Vite, Vitest, PWA, deploy workflow) | root | done |
| Game data (elements, 40 creatures + 6 hybrids, mixes, eggs, board, 30 fights) | `data/` | starter numbers |
| Data validation and cross-checks | `src/data/` | done |
| Merge board (eggs, tap, drag, mixes) | `src/sim/board.ts` | done, tested |
| Board scene with placeholder circles | `src/render/scenes/BoardScene.ts` | rough |
| Saves, log, debug menu, fights, map, book, reveal, art, sound | - | beads |

Tests: 58 passing. No GitHub repo exists yet.
