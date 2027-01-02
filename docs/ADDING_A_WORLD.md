# Adding a world

The checklist for a new world (map), taken from how worlds 4 to 8 were built. Follow it in order. One world is one bead, one commit and one version.

**Copy the newest world.** `git log --grep=world` finds each world's commit; the newest one touches every place a world needs. Search its id in `src`, `tests` and `tools` to find them again.

## 1. Decide the world (before any art)

| Choice | Rule |
|---|---|
| World id and element id | One short word, used for both and in every file name. **Check it is not taken** (`data/elements.json`). `moon` is Moonlight Jungle. |
| Name | What the grown-up tools and the spec call it. |
| Element it replaces | One of fire, water, earth, air. It takes that seat in `elements` and in the strength wheel. |
| `beats` | The one change to the wheel: whoever beat the replaced element now beats the new one. The new element beats what the replaced one beat (`beats` in `data/elements.json`). |
| Three mixes | New element + each of the other three. Each has 4 growth stages. |
| 10 creatures | Small to grand; the 10th is a proud animal with a gold crown. |
| Unlock giant | `thumpadon_<id>`: the crowned level 10 + one crowned stage 4 mix (fire's if fire is there). |
| Other giants | `worldView` allows only those whose parents can be made here. Do not list them by hand. |
| Baby power | The world **before** gets a rainbow egg that leads here, and hatching it gives that world's baby giant. Each power must be new and visible to a child. |
| Numbers | `strength` (his creatures) is twice the world before. `enemies` is `strength` x (1 + 0.12 x (world number - 2)), so each world is a little harder. The rest is the same as the world before. |
| Names | Original only. Unique across the whole journal (`data/journal.json`). No names from any existing game or show. |

Every number is a "starter - James to approve".

## 2. Paint the art

Figma image generator (`generate_image`, model gpt-image-2.5-flare). Eleven pictures, saved into `art/gen/`. Download each with `curl -sf -L -o art/gen/<name>.png <asset url>`, then **look at every one** before cutting it.

| File | Size | What |
|---|---|---|
| `bg_map_<id>.png` | 2048x1152 | Map: middle open, pale and nearly empty |
| `bg_board_<id>.png` | 2048x1152 | Board: middle and lower half calm |
| `bg_fight_<id>.png` | 2048x1152 | Battlefield: lower two thirds calm |
| `ui_tile_<id>.png` | 1024x1024 | One board tile |
| `<id>_sheet.png` | 2048x1536 | Ten creatures, 2 rows of 5 |
| `<mix>_stages.png` x3 | 2048x880 | Four stages in a row |
| `<name>giant.png` | 1536x1536 | The giant, one picture |
| `<name>giant_anim.png` | 2048x1536 | 12 frames, 4 columns x 3 rows: idle, stomp, roar |

**Key color.** Cut-outs are painted on a flat key color. Use pure green `#00FF00` for red, pink, purple and orange subjects; magenta `#FF00FF` for green ones. White subjects survive both. Say "no green anywhere in the creature" (or magenta).

### Prompt patterns that work

- **All pictures:** "detailed hand-painted", "clean dark outline, soft shading", "not babyish" (James rejected art that looked childish), "not creepy", "no text".
- **Backgrounds:** name the sky, the far landmarks, what stands at the left and right edges, and say which part stays "open, calm, plain ground with very little detail so game pieces stay readable". End: "No characters, no faces, no animals, no people, no text, no letters, no frame." The map also gets "No path, no markers".
- **Tile:** "One single square game board tile seen straight from the front, flat top-down, centered and filling most of the picture with an even margin: a rounded-corner square ... very plain and calm ... a slightly darker rim ... one tiny ... in each of the four corners ... Plain flat pure green #00FF00 background, no shadow, no text."
- **Creature sheet:** "exactly ten original X CREATURES in a grid of 2 rows by 5 columns, one per cell, wide empty gaps between them, none touching or overlapping, each whole and facing slightly right. They grow bigger and grander from first to last." Then describe all ten by position. End: "Plain flat pure #... background, completely uniform, also visible between the legs, no ground shadows, no glow, ... no text, no numbers, no grid lines."
- **Mix stages:** "Growth stages of one original creature: exactly four stages in a single row, left to right from smallest to largest, wide empty gaps between them, none touching." Then "X and Y mixed, a ... creature: 1) ... 4) ... and a neat gold crown."
- **Giant:** "a colossal fierce but friendly-enough monster dinosaur standing upright on two thick strong legs, side three-quarter view facing right, ... a tall row of big jagged <color> spikes runs down the back from neck to tail, ... No horns, nothing on the head. ... Whole body visible with margin. Plain flat pure ... background ... no ground, no shadow, no glow." The back spikes matter: the Mega glow lights them.
- **Giant animation:** "the exact same character drawn 12 times in a strict even grid of 4 columns and 3 rows, same size, same colors, the same three-quarter view facing RIGHT in every single cell, never turning toward the viewer, feet on the same baseline within each row." Repeat the giant's description, then "Row 1, idle breathing loop: ... Row 2, stomp: lifting the front foot; foot high and body leaning back; foot slamming down with body low; recovering upright. Row 3, roar attack: crouching with spikes turning brighter; spikes bright; head thrust forward with mouth wide open; mouth closing. No breath, no effects, no glow outside the body."

## 3. Cut the art

| Tool | Add the world to |
|---|---|
| `tools/cut-ui-art.py` | the key-color list in `main()` (backgrounds and tile). Run `python tools/cut-ui-art.py <id>` |
| `tools/cut-world-art.py` | `SHEETS`; `GREEN` if painted on green; `WARM` for orange ones; `KEEP` to keep turquoise. Run with the four sheet names |
| `tools/cut-secret-art.py` | `SECRETS` |
| `tools/cut-secret-sheet.py` | `IDS`, `SOURCES`, `MOUTHS` (read off the frames); `NUDGES` if a frame jumps sideways |
| `tools/cut-mega-glow.py` | `TESTS` (color test for the spikes), a region, `REGIONS`. Run `python tools/cut-mega-glow.py thumpadon_<id> --sparks` |

Look at the cut creatures on a dark background: check for key-color fringes and holes.

**Reading off the giant.** After the first cut of the animation, draw the 12 frames with gridlines measured from the feet (`meta.origin` in the atlas) and read the eye and mouth of each. Then draw the crown on every frame before looking in the game: it should sit on the skull. The crown offsets of the last giant mostly carry over, but check the rearing stomp frame and the last roar frame (some sheets stand up again), and lower or raise all 12 if it floats or sinks.

## 4. Data (`data/`)

| File | Add |
|---|---|
| `elements.json` | the element (color, shape, beats) |
| `creatures.json` | 10 creatures `<id>_1..10` (power 1, 2, 4 ... 512) and 3 hybrids (power 1.5, `parents`) |
| `mixes.json` | 3 mixes |
| `eggs.json` | `elementWeights.<id>: 1` |
| `secret.json` | the giant form `{ id, name, a: element, b: mix, color }`, before `finale` |
| `journal.json` | 23 entries: `<id>_1..10`, `<mix>_s1..s4`, the giant. Story at most 120 characters, simple enough to read aloud |
| `worlds.json` | the world block, last in the list |
| `hatch.json` | the new baby power's number and a sentence in `_note` |

## 5. Code

| File | Add |
|---|---|
| `src/save/types.ts` | `WORLD_COUNT` |
| `src/render/artKey.ts` | `ART_ELEMENTS`, `ART_HYBRIDS`, `ART_SECRETS` (before prism) |
| `src/audio/sfx.ts` | `SHOOT_BEND` |
| `src/render/feel.ts` | `PROJECTILE_STYLES` for the element and 3 mixes; `EruptionStyle`; `ERUPTIONS` for the giant |
| `src/render/eruption.ts` | the style's colors (`SHARDS`) and its `case` |
| `src/render/scenes/FightScene.ts` | the element's hit burst `case` |
| `src/render/megaLook.ts` | `EYES` and `LOOKS`: eye and crown per frame, eye color, spark colors, sparks |
| `src/data/schema.ts`, `src/save/hatch.ts` | the new baby power (schema, then a pure function), and where the scene uses it |
| `tests/helpers/full-bot.ts` | the power, so the balance numbers include it |

## 6. Tests

Update the counts and lists, then run only these while working:

- `tests/jungle-volcano.test.ts`: the `WORLDS` entry, `FROM_EARLIER` (add the new giant), and the number of babies in the layout loop (the hatch chain follows the world list by itself)
- `tests/worlds.test.ts`: the world list
- `tests/art-key.test.ts`: +10 element, +12 stage and +1 secret keys
- `tests/data.test.ts`: journal entries +23
- `tests/mega-render.test.ts`: number of giants
- `tests/hatch.test.ts`: the new power

`npm test` (all of it) and `npm run build` must pass before a push. `tests/world1-unchanged.test.ts` and `tests/save-compat.test.ts` must pass without edits.

The corner by the nest shows the ten newest babies; all of them still help.

**Balance check** (throwaway test file, delete after): 48 runs of `playToEgg(seed, rulesFromData(data, N), ...)` with the babies from all earlier worlds. Record median and worst minutes to the first giant and to the end, the share of fights lost, the worst losing streak and anyone stuck. Run it with and without the newest baby power.

## 7. Look at it

`npm run dev`, then use the grown-up tools (five taps on the version tag) to switch World. A script can instead start any scene with a made-up save through `window.__sproutAndSpark` (dev server only). At iPad size (1366x1024) check: board, a fight, the map (path dots visible? else set `path`), book pages, shop, the giant's idle, stomp and roar, its Mega 8 crown and glow, all the babies by the nest, and the rainbow egg screen of the world before. No console errors. Stop the dev server.

## 8. Ship

1. `docs/GAME_SPEC.md`: a section for the world, with the measured numbers. Drop "the last world" from the one before.
2. `CREDITS.md`: a row for the art.
3. `public/js/config.js`: bump `GAME_VERSION`.
4. Commit all of it (art sources in `art/gen` too), message `X.Y.ZZZ: <World>, an Nth world with ...`.
5. Push `origin main`, watch the deploy (`gh run watch`), check the live `js/config.js`.
6. Close the bead.

## Its music

Add the world to `worlds` in `data/music.json`, naming one of the song lists there (without it the world plays the home songs).
