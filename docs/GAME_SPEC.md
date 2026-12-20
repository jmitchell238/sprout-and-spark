# Sprout & Spark - game spec

The design (`docs/superpowers/specs/2026-12-19-sprout-and-spark-design.md`) says what the game is. This file says how it plays, with numbers. **Every number here is a starter. James to approve.** The numbers live in `data/*.json`; if this file and the data disagree, stop and ask.

## 1. Elements

Four elements (`data/elements.json`). Fire's first creature is called Spark and Earth's first is called Sprout; the four are:

| Id | Name | Placeholder color | Placeholder shape |
|---|---|---|---|
| fire | Fire | orange | triangle |
| water | Water | blue | circle |
| earth | Earth | green | square |
| air | Air | lavender | diamond |

Each element has levels **1..10** (starter - James to approve). Every level is its own named creature (`data/creatures.json`), drawn bigger and fancier than the one before. Level 10 is the top; two identical level 10s merge into a champion (section 4).

| Level | Fire | Water | Earth | Air |
|---|---|---|---|---|
| 1 | Spark | Drip | Sprout | Puff |
| 2 | Flicker | Splash | Seedling | Breeze |
| 3 | Ember | Bubble | Pebble | Feather |
| 4 | Cinder | Puddle | Moss | Gust |
| 5 | Blaze | Ripple | Bramble | Whirl |
| 6 | Torchtail | Wavelet | Boulder | Swoop |
| 7 | Sunfox | Tidepup | Rootbear | Skyfin |
| 8 | Flamewing | Reefray | Cliffram | Cloudbird |
| 9 | Magmaroar | Stormwhale | Crystaling | Galewing |
| 10 | Solar Phoenix | Ocean Serpent | Mountain Giant | Storm Eagle |

These names are placeholders for James to react to.

## 2. Power

Each level is worth **2x** the level below (starter - James to approve): power = 2^(level - 1), so level 1 is 1 and level 10 is 512. A hybrid at level L has power 1.5 x 2^(L - 1) (starter).

## 3. The board

- Starts **4 x 3** (starter). It grows with fight level (`data/board.json`): 4 x 4 at fight level 4, 5 x 4 at 8, 5 x 5 at 14 (starter).
- Every cell is a touch target of at least 110 x 110 world units. World is 1600 x 1200, landscape.
- Pieces keep their row and column when the grid grows.

## 4. Merging

- **Tap** a creature. Its **nearest match** (same element or hybrid, same level; ties go to the lower cell number) hops to the tapped cell and the two become one creature one level higher, there.
- **Drag** one creature onto another does the same, and the child picks the partner.
- **No automatic chains** (James, 2026-12-19). A merge joins only the two creatures the child chose. If the new creature has a match, it glows and waits for the child's own tap.
- A creature with no match and no mix partner does nothing when tapped. Creatures that can be tapped glow softly.
- **Level 10s make a champion** (James, 2026-12-20). Two IDENTICAL creatures at level 10 (same element, or the same hybrid) can be combined by tap or drag. There is no level 11: they merge into ONE **champion** of that same kind that STAYS on the board (at the tapped or dropped cell; the other cell becomes empty). A champion is drawn a little bigger with a gold glow ring and a small crown, and fights with **double power** (starter - James to approve, `data/board.json` `champion.powerMultiplier`). Champions never combine or mix with anything, not with each other and not with a plain level 10; they can be dragged to empty squares. The kind also earns the gold medal on its book slot. No star, no lucky egg, no new creature (no reveal, no best level), and it never chains. A champion is only removed by selling it to the coin jar (section 7b).

## 5. Mixes

Two **different elements at the same level** can mix (`data/mixes.json`). The mix makes a **hybrid** one level up, like a normal merge does. If a same-creature match exists, it is used before a mix. Hybrids do not mix with anything; two identical hybrids merge like any other pair. Mixes need level 9 or lower (the result is level 10 or lower).

| Mix | Hybrid |
|---|---|
| fire + water | Steam |
| fire + earth | Lava |
| fire + air | Lightning |
| water + earth | Mud |
| water + air | Rain Cloud |
| earth + air | Dust Bunny |

(All starter - James to approve. Open question for James: should a hybrid be one creature kind that levels up, as built, or six hybrids times ten levels each with their own picture?)

## 6. Eggs

One big egg button (`data/eggs.json`, starter - James to approve):

- Pressing it hatches **ONE creature** into the first empty cell (reading order, left to right, top to bottom), one tap per egg (James, 2026-12-20). A saved lucky egg is spent on that one hatch. No coins, no cooldown shown as a number; the button simply works whenever there is an empty cell.
- Each egg picks an element evenly at random (equal weights).
- Hatch level = (best level reached of that element) - 2, never below 1.
- **Lucky egg:** 20% of eggs hatch one level higher (capped at 10), with gold sparkle.
- A full board: pressing the egg only wiggles it.

## 7. Fights

(Starter - James to approve.)

- Big sword-picture button. Fights are **board against board**: the player's creatures stand on their board (left) in the cells they sit in, and the enemy board of the same shape (right) has one enemy in every cell. The player watches the two boards attack back and forth. At the top of the merge board a small preview shows the boss (if any) and up to 5 enemy faces with an "xN" count.
- About **10 seconds** of automatic battle at fast speed. A skip button is always there.
- Strength wheel: **water > fire > earth > air > water**. The stronger side deals 1.5x damage. Shown with big, clear effects, no text.
- Enemy teams for fight levels 1..30 are in `data/fights.json`, made by `tools/gen-fights.mjs` from `data/fights.original.json` (James approved the **even split** 2026-12-19): every fight has one enemy per cell of the player's board at that level (12, 16, 20, then 25), and each level's enemy total power is its old total split evenly over those creatures (total from the old total up to 1.1x; where the old total is smaller than the cell count, every enemy is level 1). Enemy levels are 1 to 10, mixing all four elements. A **boss every 10**: one enemy marked `boss` in the middle cell with 3x power and about half the total, the rest are normal helpers. After 30 the levels go on forever: the last 10 repeat with +0.1 power per level lap.
- **Win:** stars and the next fight level on the map.
- **Too weak:** the child gets one free lucky egg and can try again. Nothing is lost, nobody sees "you lose".

## 7b. Coins and selling

Gold coins are a plain number in the save (`coins`, default 0). No real money, no shop, no timers. All numbers are in `data/coins.json` (starter - James to approve).

- **Fights pay coins.** A win pays `5 + 2 x fight level`, times 3 for a boss fight. A too-weak fight pays 2. The coins fly from the sword into the coin counter in the top bar (gold coin picture and a number, right of the star count).
- **Sell by dragging.** A coin jar sits beside the egg and sword column. While any creature is being dragged the jar wiggles and glows. Dropping a creature on it sells it: the creature shrinks into the jar, coins pop out and fly to the counter.
- **Prices** (`sellPrice` in `src/sim/board.ts`): level squared x 1; a hybrid gets x 1.5 (rounded); a champion sells for a flat 500. Level 1 = 1, level 10 = 100, level 10 hybrid = 150. Champions can be sold, which is how they are cleared off the board.
- Nothing is spent yet; the coins are a number to watch grow.

## 8. Map and book

- The map is a path of fight levels with a boss every 10. Endless after the hand-made ones.
- First time a creature is made: a big reveal, then it goes in the **book**. The book has a page per element (and a page for hybrids) with silhouettes for creatures not found yet.

## 9. Daily gift

One lucky egg a day, no streak, nothing lost by missing days. The day comes from the device date, read by the platform layer, never by the sim.

## 10. Players and saves

Each child is a face with a colored ring and has their own save. Saves are encoded with a checksum and a last-good copy, saved on every change (ported from Leafguard). Storage names all start with `sprout-and-spark` because every game shares the same origin.

## 11. Kid rules

No ads, purchases, accounts, trackers, streaks, pressure timers, loot-box feel or reading. Touch targets at least 110 world units. Original names and art only.

## 12. Left to the builder (decided in the beads, James approves)

Grid growth details, the enemy curve numbers, creature art and names, the sound, and how a hybrid is drawn at each level.
