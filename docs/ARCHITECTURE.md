# Architecture

Read `docs/GAME_SPEC.md` first. The key idea, same as Leafguard:

> **The game logic is pure TypeScript. It never imports Phaser, the DOM, or anything from the browser.** Phaser only draws what the logic says and sends the player's taps in as function calls.

That makes the logic testable with Vitest in plain Node and keeps it deterministic. The seed for randomness is chosen in the render layer and passed in.

## 1. Stack

| Thing | Choice |
|---|---|
| Language | TypeScript, `strict` |
| Engine | Phaser 4.3.0 (same as Leafguard) |
| Bundler / dev server | Vite (`base: '/sprout-and-spark/'`) |
| Tests | Vitest (Node environment) |
| Data validation | zod 4 |
| Save storage | idb-keyval (IndexedDB) with a localStorage fallback (to be ported) |
| PWA | vite-plugin-pwa (Workbox) |

## 2. Folder layout

```text
sprout-and-spark/
  AGENTS.md  README.md  LICENSE
  index.html  package.json  tsconfig.json  vite.config.ts  vitest.config.ts
  .github/workflows/deploy.yml     builds and deploys to GitHub Pages (no remote yet)
  public/
    js/config.js                   GAME_VERSION, read by vite.config.ts and the Arcade Hub
    icons/                         placeholder icons (tools/make-icons.mjs)
    assets/                        shipped art and audio (later)
  data/                            elements, creatures, mixes, eggs, board, fights (plain JSON)
  docs/                            specs
  src/
    main.ts                        creates the Phaser game
    data/                          schema.ts (zod), validators.ts (cross-file checks), load.ts
    sim/                           PURE: board.ts, rules.ts, rng.ts   (fight sim goes here later)
    render/                        Phaser only: scale.ts, scenes/BootScene.ts, scenes/BoardScene.ts
    save/                          (later) codec, profiles, store, backup - port from Leafguard
    platform/                      (later) log, diagnostics, update, hub link - port from Leafguard
    audio/                         (later)
  tests/                           board, data, purity tests
  tools/                           make-icons.mjs
```

## 3. The sim

`src/sim/board.ts` holds the merge board. Everything is a function from a board to `{ board, events }`; boards are never changed in place.

- `createBoard(cols, rows)`, `resizeBoard`, `gridForFightLevel`
- `spawnEggs(board, rng, best, rules)` hatches one creature in the first empty cell. `eggLevel` is the hatch rule.
- `tapMerge(board, index, rules)` finds the nearest match (or mix) and merges. No automatic chains. `dragMerge(board, from, to, rules)`.
- `canTap` says whether a cell would do something (for the soft glow).
- `updateBest(best, events, rules)` and `creaturesMade(events)` feed progress and the book.
- Events (`hatch`, `merge`, `mix`) are what the renderer animates. The sim never waits for animations.

`Rules` is built from the data files by `rulesFromData` (`src/sim/rules.ts`) so the sim never imports JSON.

`tests/purity.test.ts` fails if anything in `src/sim` uses Phaser, the DOM, the clock or `Math.random`.

## 4. Data

All numbers live in `data/*.json`. `src/data/load.ts` reads and validates every file with zod, then `crossCheck` (`validators.ts`) checks they agree (every element has levels 1..10, power doubles, the strength wheel is a single loop, every pair of elements has a mix, fights 1..30 exist with a boss every 10, the board only grows). The game refuses to start on bad data. `tests/data.test.ts` covers it.

## 5. Render

`BootScene` loads data into the registry and starts `BoardScene`. `BoardScene` draws placeholder colored circles with the level inside, one tap target per cell, and the big egg button. World is 1600 x 1200, scale mode FIT, centered. Painted art, reveal, fight, map and book are separate scenes added by later beads.

## 6. Save format (planned, port from Leafguard)

Per-player blob `"SS1:" + base64(utf8 JSON) + "." + checksum`, last-good copy, save on every change, backup and restore. Player list in `profiles`. Keys all start with `sprout-and-spark`.

## 7. Versioning

`public/js/config.js` holds `const GAME_VERSION = 'X.Y.ZZZ';`. `vite.config.ts` reads it into `__APP_VERSION__`. Bump on every pushed commit.
