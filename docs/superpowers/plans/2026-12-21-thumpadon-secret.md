# Thumpadon Secret Monsters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A hidden family of six original giant monsters, unlocked by dragging one champion onto another.
**Architecture:** A separate `data/secret.json` feeds an optional `secret` block on `Rules`. The pure sim makes the monsters and emits a `secret` event; the scenes animate it. Elements, mixes, shop and normal book pages are untouched.
**Tech Stack:** TypeScript strict, Phaser 4, Zod, Vitest, Python + Pillow for art cutting.
**Spec:** `docs/superpowers/specs/2026-12-21-thumpadon-secret-design.md`

## Global Constraints
- `src/sim` stays pure: no Phaser, DOM, clock or Math.random.
- All balance numbers live in `data/*.json`.
- Both parents must be champions. Drag only. No hint or glow beforehand.
- Other combos do nothing until `thumpadon:10` is in that player's `found`.
- Old saves still load; do not bump SAVE_VERSION.
- Kids' screens have no words. Nothing gory. Original names and art only.
- Run only targeted tests per task. Do NOT commit or push; James has not asked for it.

## Review Focus
1. Two identical secret monsters dragged together: nothing happens, both stay.
2. Right champions but not unlocked: snap back, both stay.
3. Only one parent is a champion: nothing happens.
4. Full, stuck board holding a secret monster: rescue never changes or removes it.
5. Tapping during the entrance: it ends cleanly and the monster is on the board.

### Task 1: Data and combine rule
**Files:** create `data/secret.json`; modify `src/data/{schema,load,validators}.ts`, `src/sim/{board,rules}.ts`, `src/render/feel.ts` (planAnimation only); test `tests/secret.test.ts`.
**Produces:**
- `data/secret.json`: `{ "level": 10, "unlock": "thumpadon", "power": 4000, "finalePower": 10000, "sell": 1500, "finaleSell": 4000, "forms": [{id,name,a,b,color}], "finale": {id,name,color} }`
  - thumpadon / Thumpadon / fire+lava / #d32f2f; thumpadon_tidal / Tidal / water+rain_cloud / #1e88e5; thumpadon_storm / Storm / air+lightning / #5e35b1; thumpadon_grove / Grove / earth+mud / #558b2f; thumpadon_mist / Mist / steam+dust_bunny / #90a4ae; finale thumpadon_prism / Prism / #ec407a
- `SecretFileSchema`, `GameData.secret`, `Rules.secret?: SecretRules` (the same shape)
- `isSecret(kind: string, rules: Rules): boolean`
- `secretResult(a: Piece, b: Piece, rules: Rules, unlocked: boolean): string | null`
- `dragMerge(board, from, to, rules, secretUnlocked = false)`
- `BoardEvent` and `AnimStep` member `{ type: 'secret'; from; to; a: string; b: string; kind: string; level: number }`
**Steps:**
- [ ] Write failing tests: fire champion + lava champion makes `{kind:'thumpadon', level:10}` at `to`, empties `from`, works in both orders and while locked; the other four pairs return no events while locked and the right form when unlocked; any two different non-finale forms make `thumpadon_prism`; same form twice, prism + anything, one non-champion parent, and unlisted champion pairs all give no events and the same board; `tapMerge`, `canTap`, `findMatch`, `findMix` never act on champion or secret pairs; `rescueBoard` never chooses or copies a secret; `sellPrice` is 1500, prism 4000; `creaturesMade` includes the secret; a board without `rules.secret` behaves as before.
- [ ] Run `npx vitest run tests/secret.test.ts`: fails.
- [ ] Implement. crossCheck: ids unique against all creatures, parents known, no duplicate pair, `unlock` is a form, no champion kind used twice.
- [ ] Run `npx vitest run tests/secret.test.ts tests/board.test.ts tests/data.test.ts tests/feel.test.ts tests/purity.test.ts` and `npm run typecheck`: pass.

### Task 2: Fight strength and blast
**Files:** modify `src/sim/fight.ts`; test `tests/secret.test.ts`, `tests/fight.test.ts`.
**Produces:** `creaturePower` returns the flat secret power. A secret attacker emits one `hit` per living enemy each tick, `damage = power * TICK_SECONDS / livingEnemies`.
**Steps:**
- [ ] Failing tests: each form's power (4000) beats the fight power of its two parent champions added together; prism (10000) beats two forms; a tick with 3 living enemies gives 3 hits whose damage sums to `power * 0.5`; fights without secrets give identical events for the same seed.
- [ ] Implement, then run both test files: pass.

### Task 3: Pictures
**Files:** create `tools/cut-secret-art.py`, `public/assets/creatures/thumpadon*.png` (6 files, 512 x 512, transparent); modify `src/render/artKey.ts`, `src/render/draw.ts`, `CREDITS.md`; test `tests/art-key.test.ts`.
**Sources:** `art/gen/thumpadon_v5.png` -> `thumpadon.png`; `thumpadon_{tidal,storm,grove,mist,prism}.png` keep their names. Flatten to white, `key_white`, trim, center with feet near the bottom.
**Produces:** `ART_SECRETS`; `artKey(secretId, 10)` returns the id; `colorForKind` knows secrets; secrets draw 1.35x with no level badge and no crown.
**Steps:**
- [ ] Failing art-key tests, implement, pass.
- [ ] Open all six cut pictures: no white halo, and no holes in Tidal's white belly, Prism's cream belly or Mist's pale smoke.

### Task 4: Entrance, roar and book page
**Files:** create `src/render/secretEntrance.ts`; modify `BoardScene.ts`, `BookScene.ts`, `src/render/book.ts`, `src/audio/sfx.ts`, `data/sounds.json`; test `tests/book.test.ts`, `tests/audio.test.ts`, `tests/secret.test.ts`.
**Produces:**
- `entranceTimeline(first: boolean): { darkMs; steps: { at; shake }[]; eyesAt; roarAt; endMs }`. First Thumpadon: three steps, shake strictly rising, `endMs <= 5000`. Other forms: one step, `endMs <= 2500`.
- Cues `stomp` and `roar` (synth fallback; roar is deep and thrilling, not harsh).
- `bookPages(data, found?)`: adds a last page `secret` with 6 slots only when `found` has `thumpadon:10`. Unfound forms are silhouettes; recipes show the two parents.
**Steps:**
- [ ] Failing tests for the above, plus: `bookPages(data)` is unchanged and `unlockBook` never adds a secret.
- [ ] Implement. BoardScene passes `found.has('thumpadon:10')` to `dragMerge`; secrets skip the normal reveal; a tap during the entrance settles through the existing generation guard.
- [ ] Targeted tests and typecheck: pass.

### Task 5: Fight visuals and grown-up button
**Files:** modify `FightScene.ts`, `feel.ts`, `src/save/debug.ts`, `DebugScene.ts`; test `tests/debug.test.ts`, `tests/feel.test.ts`.
**Produces:** the monster plays `roar`; at the release frame it lobs one big glowing boulder in the form's color from `launchPoint()`, which bursts on the enemy side into an eruption under every target together (lava geysers, waves, lightning, vines, mist, crystals). Never a straight breath beam. One roar per attack, not one per hit. `FightScene.place()` must allow for the monster's size so its feet stand on the stump; `placeSecretPair(save, data): SaveData` puts a fire champion in cell 0 and a lava champion in cell 1, leaving other cells alone; a "Secret test" button.
**Steps:**
- [ ] Failing tests for `placeSecretPair` and the form styles, implement, pass.

### Task 6: Check in the real game
- [ ] Update `docs/GAME_SPEC.md`.
- [ ] Play it: test button, drag, entrance, book page, fight, reload. Take screenshots.
- [ ] `npm test` and `npm run build`: all pass. Report to James; he decides on commit and push.

### Task 3b: Sprite sheets, the Leafguard way (James, 2026-12-21; do before Tasks 4 and 5)
**Pattern to port:** `C:\Users\jmitc\workspace\Games\leafguard` (read only): `tools/cut-sprite-sheet.py`, `src/render/anim/AnimalSprite.ts`, `src/render/anim/animMath.ts`, `src/render/anim/animalDefs.ts`.
**Files:** create `tools/cut-secret-sheet.py`, `src/render/anim/{MonsterSprite,animMath,monsterDefs}.ts`, `public/assets/anim/<id>.{png,json}` and `<id>_anchors.json`; test `tests/anim.test.ts`.
**Sources:** `art/gen/<id>_anim.png`, 4 columns x 3 rows: `idle`, `stomp`, `roar`.
**Produces:**
- Atlas frames `<action>_<n>` (Phaser JSON hash), one shared canvas, feet on one baseline, `meta.origin` = feet point. Page at most 2048 x 2048.
- Anchors: mouth launch point per frame; `roar` release frame 2, `stomp` impact frame 2.
- `MonsterSprite`: `play(action, { rate? })`, `face(side)`, `update(deltaMs)`, `launchPoint()`, `onRelease`, `destroy()`. `idle` loops 0,1,2,3,2,1 at 3 fps; `stomp` and `roar` play once, then return to idle.
- `monsterDef(id): MonsterDef | null`. When the atlas is missing, callers fall back to the still picture.
**Used by:** Task 4 (idle on the board, stomp and roar in the entrance) and Task 5 (idle and roar in fights; the blast leaves from `launchPoint()`).
