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

- Starts **4 x 3** (starter). It grows with fight level (`data/board.json`): 4 x 4 at fight level 4, 5 x 4 at 8, 5 x 5 at 14, **6 x 6 at 75**, **7 x 7 at 100** (starter).
- Every cell is a touch target of at least 110 x 110 world units. World is 1600 x 1200, landscape.
- Pieces keep their row and column when the grid grows. A save that is already past a growth level opens with the bigger board.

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

### Secret giant monsters

Hidden on purpose: no hint, glow or book page until the first one is made. Data in `data/secret.json` (starter numbers - James to approve); rules in `src/sim/board.ts` (`secretResult`).

- Dragging one **champion** onto another makes a giant: fire + lava = **Thumpadon**. Until that player has found him, no other combo works. Then: water + rain cloud = Tidal, air + lightning = Storm, earth + mud = Grove, steam + dust bunny = Mist, and any two different giants (not Prism) = **Prism**. A tap never does this, and two of the same giant do not combine.
- Fight power is flat: 4000, Prism 10000. A giant's attack is shared between every living enemy: he roars and lobs a boulder, and the ground erupts under all of them (lava, waves, lightning, vines, mist or crystals). They sell for 1500, Prism 4000, and are never in the shop.
- The first Thumpadon has a 5 second entrance (dark, three footsteps, eyes, roar); every later giant has a 2.5 second one. A tap ends it.
- They move with sprite sheets (`public/assets/anim`, cut by `tools/cut-secret-sheet.py`, played by `src/render/anim/MonsterSprite.ts`): idle, stomp and roar.
- The grown-up tools have a "Secret test" button that puts the two champions in the first two cells, replacing what is there.

**Mega levels** (James, 2026-12-21). Drag a champion (any kind) onto a giant, or the giant onto the champion: the giant eats it and gains one Mega level, up to 8. The giant ends up where it was dropped. A tap never feeds a giant, a giant at Mega 8 eats nothing more, and a level 10 creature that is not a champion is not food. The other combos still come first; two different giants making Prism keeps the higher Mega level of the two. Each Mega level adds a quarter of the giant's base fight power (Mega 8 is 3x) and one champion's price to what he sells for. The save keeps each creature's Mega level and the best one reached for each giant. The grown-up tools' "Mega test" puts Thumpadon and three champions in the first four cells. Numbers are in `data/secret.json` (`mega`).

**How a Mega giant looks and sounds.** Every giant wears a gold badge on the board, in fights and in the book: 10 when new, then 11 to 18. Each Mega level makes him a little bigger (1.25 times at Mega 8). From 2 his eyes glow a little, from 4 his painted crystals light up in their own colors and give off a few tiny sparks, from 6 the ground under him is cracked and glowing, and at 8 he wears the painted gold crown (`public/assets/ui/crown.png`, which champions and bosses wear too). The eye glow, crystals and ground are in his own color. Feeding is a quick chomp, a flash, then a GIANT ROAR with the screen shaking, deeper and longer each level (the biggest at 8); a tap skips it. The first time a giant reaches 8 he gets a full-screen moment (under 4 seconds, a tap skips it) with eight stars and the crown dropping on, and from then on his attack in fights erupts twice. The book shows eight stars under each found giant, filled up to his best. The drawing is `src/render/megaArt.ts`, the numbers and positions `src/render/megaLook.ts`. The crystal light is one extra see-through sheet per giant (`public/assets/anim/<id>_glow.png`), made by `tools/cut-mega-glow.py`; run it again if a sheet changes.

**Giant bosses** (James, 2026-12-21). Once a player has found Thumpadon, every 10th fight level from 40 (40, 50, 60, ...) is one wild giant alone instead of the usual boss team. They take turns: Thumpadon, Tidal, Storm, Grove, Mist, Prism, then round again. He has three times the strength of a normal level there, wears the Mega level that strength is worth (none to 8), and hits everybody at once; a win pays three times a normal boss, a loss still gives the free lucky egg. He stands very big on the right, a shade darker, on a ground shadow. His picture replaces the red fist by the strength bar and sits on that map node. Before the unlock nothing hints at any of it. The grown-up tools' "Giant boss" button jumps to the next one and counts Thumpadon as found. Numbers are in `data/secret.json` (`bosses`, starter numbers).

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
- **Pace** (James, 2026-12-24: Anakin could not tell who throws what). The battle is automatic and shows one attack at a time, about 0.7 seconds each at 1x (`FIGHT_PACE` in `feel.ts`); the shooter grows while it shoots. The sim's hundreds of small hits are shown as about 40 attacks (every knockout, plus others in between, each carrying the damage of the hits left out), so a normal fight takes about 30 seconds. A crowded one takes a little longer. Top right: a speed button (1x, 2x, 3x, then 1x again; every fight starts at 1x) and beside it a skip button that jumps to the result. None of this changes who wins.
- Strength wheel: **water > fire > earth > air > water**. The stronger side deals 1.5x damage. Shown with big, clear effects, no text.
- Enemy teams for fight levels 1..30 are in `data/fights.json`, made by `tools/gen-fights.mjs` from `data/fights.original.json` (James approved the **even split** 2026-12-19): every fight has one enemy per cell of the player's board at that level (12, 16, 20, then 25), and each level's enemy total power is its old total split evenly over those creatures (total from the old total up to 1.1x; where the old total is smaller than the cell count, every enemy is level 1). Enemy levels are 1 to 10, mixing all four elements. A **boss every 10**: one enemy marked `boss` in the middle cell with 3x power and about half the total, the rest are normal helpers. After 30 the levels go on forever (see the next point). The rule of one enemy per cell still holds on the bigger boards (36 enemies from level 75, 49 from 100): the extra places are filled by cycling through that level's non-boss enemies in order (same kinds, levels and power). A boss fight still has exactly one boss, moved to the middle place of the bigger team.
- **Strength after level 30** rises smoothly, with bosses as the big spikes (numbers in `endless` in `data/fights.json`; change them in `data/fights.original.json`). The last 10 teams (21..30) still take turns (`repeatLast`), but the strength no longer comes from the team: the anchor is the total of the last hand-made level that is not a boss (level 29, 2240). A normal level L totals anchor x (1 + `growthPerLevel` 0.01 x (L - 29)), so 31 is 2284.8, 39 is 2464 and 99 is 3808. A boss level is `bossMultiplier` 1.5 x what a normal level would be there, so 40 is 3729.6 and 100 is 5745.6. To keep the number on a creature honest, every enemy level in the team first moves by one shared whole step (kept in 1..10), the step that brings the team's natural total closest to the target; then every power is scaled by one shared factor to hit the target exactly. A boss keeps 3x the power of a normal creature of its level. Levels 1..30 are exactly as hand-made (so the level 30 boss, 1600, stays weaker than level 29).
- **Win:** stars and the next fight level on the map.
- **Too weak:** the child gets one free lucky egg and can try again. Nothing is lost, nobody sees "you lose".

## 7b. Coins and selling

Gold coins are a plain number in the save (`coins`, default 0). No real money, no shop, no timers. All numbers are in `data/coins.json` (starter - James to approve).

- **Fights pay coins.** A win pays `5 + 2 x fight level`, times 3 for a boss fight. A too-weak fight pays 2. The coins fly from the sword into the coin counter in the top bar (gold coin picture and a number, right of the star count).
- **Sell by dragging.** A coin jar sits beside the egg and sword column. While any creature is being dragged the jar wiggles and glows. Dropping a creature on it sells it: the creature shrinks into the jar, coins pop out and fly to the counter.
- **Prices** (`sellPrice` in `src/sim/board.ts`): level squared x 1; a hybrid gets x 1.5 (rounded); a champion sells for a flat 500. Level 1 = 1, level 10 = 100, level 10 hybrid = 150. Champions can be sold, which is how they are cleared off the board.
- Coins are spent in the shop (7c).

## 7c. The shop

A market stall with no words, for spending coins. Numbers are in `data/shop.json` (starter - James to approve): `creatureMultiplier` 3. Pure rules in `src/sim/shop.ts`; layout in `src/render/shop.ts`.

- **Button.** A little striped-awning stall sits on the board screen in the coin jar's column, just above the jar.
- **What is for sale** (since 0.0.071). One egg per element of the world priced like the creature it hatches, and creatures the child has found that are well below what he has made in this world: an element level at least two under his best of it here, a mix level at least one under the lower best of its two elements. Price is `creatureMultiplier` (3) x the sell price (a mix is automatically x1.5). Champions are not sold.
- **Screen** (redesigned 0.0.073, James: it looked rough and needed too much arrow scrolling). Nothing scrolls. The painted stall (`bg/shop.jpg`) is the background. Down the left, the characters as big pictures in two columns (up to 10): the four elements, then each mix he has found, each shown at the highest level he has made. The open one has a gold border; tapping another opens it. On the right, a grid of four by three for the open character: the egg first (with a small picture of what it hatches and that level), then levels 1 to 10, so a level sits in the same place on every tab (a mix has no egg and leaves that place empty). A level **for sale** shows its art, level badge, coin and price; greyed with a padlock when he cannot pay. A level **not for sale** has no price: faded art if he has made it, a "?" if not. **Nothing in the store moves by itself.** Layout in `src/render/shop.ts`; what is on each tab is `shopTabKinds` and `shopSlots` in `src/render/shopVisit.ts`.
- **Buying.** Tap a card: it is bought at once and the child **stays in the store** on the same tab. The coin number drops, the sound plays, the card pops and a small copy flies to the back arrow: it has gone to the board. Nothing waits, so different cards can be tapped as fast as he likes; only a second tap on the same card within 250 ms is ignored. The save is written after every purchase.
- **Game principles.** 19 and the young-children rules apply: big targets, no words, a wrong tap costs nothing (a shake and a sound). 20 (teach, test, twist) is skipped: the shop is not a challenge. The action-game rules do not apply.
- **Leaving.** The back arrow takes every purchase of the visit to the board, where they all hatch from eggs together (within 1.4 s however many there are), then any first-time reveal plays. A tap on the board skips it. With nothing bought the board is simply as it was. Pure visit bookkeeping is `src/render/shopVisit.ts`.
- **Can't buy.** A card that costs too much, or is not for sale, shakes. If the board is full (also the moment a purchase fills it), a coin pot stands still on the shop screen; tapping any item then shakes it and gives the pot one short wiggle, to hint at selling.

## 8. Map and book

- The map is a path of fight levels with a boss every 10. Endless after the hand-made ones.
- First time a creature is made: a big reveal, then it goes in the **book**. The book has a page per element (and a page for hybrids) with silhouettes for creatures not found yet.
- **Names and the journal** (James, 2026-12-21). Under every picture in the book is the character's name, or "???" until it is found. Tapping a picture or name opens its journal page, an open storybook: on the left a big picture with the level badge, a crown for a champion (or a Mega 8 giant) and the Mega stars of a giant (giants move, and roar when tapped); on the right the name, a short story to read aloud, what it is strong against (a sword, then the element from the strength wheel; mixes and giants have none) and how it is made. Under the big picture of a found character is one row of stats, without words: a sword and how hard it hits (twice its fight power, so every number is whole), then a red heart and its health in a fight (fight power times the fight's length), with commas at the thousands. A champion shows champion numbers and a giant those of its best Mega level; unfound characters show none. Arrows turn to the previous and next found character in book order, wrapping round (no arrows with fewer than two found); the close button or a tap outside the book goes back, to the book page of the character last shown. An unfound character shows its silhouette, "???" and the recipe only. Names and stories are in `data/journal.json` (checked at start-up: one entry per creature picture, names matching the data files, stories at most 120 characters). No other screen has these words. Details: `docs/superpowers/specs/2026-12-21-journal-design.md`.

## 9. Daily gift

One lucky egg a day, no streak, nothing lost by missing days. The day comes from the device date, read by the platform layer (`src/platform/today.ts`), never by the sim.

- **The picture.** While a gift is waiting, a golden egg wrapped with a red bow (`ui/gift.png`, or a drawn egg and ribbon with `?art=0`) stands on free meadow right of the board, at least 150 world units tall (`boardLayout().gift`: beside the coin pot when there is room, else above or beside the gear). It gives a tiny hop every few seconds; no glow or pulse. When none is waiting there is nothing: no timer, greyed egg or words.
- **Opening it.** A tap pops the wrapping with sparkles and hatches exactly one lucky egg into the first empty cell (as for a too-weak fight). On a full board the egg is kept (`luckyEggs` + 1, for the next egg press) and is seen flying to the nest.
- **Once a day, each player.** The save holds `lastGift`, the local date of the last claim; a gift is waiting whenever that is not today. So only one ever waits, missed days cost nothing, and a clock set back or forward never locks a child out (the price: changing the clock gives another). The day and the egg are written in one save.
- **New day with the game open.** Checked when the board starts, when the page becomes visible again, after a fight, and once a minute.
- **Testing.** The grown-up menu's "Gift again" clears `lastGift`.

## 9b. Friends ask (since 0.0.049)

Three little creatures he has found stand in a strip left of the board, each with a picture bubble of what he wishes for. No words, timers or pulsing. Numbers are in `data/requests.json` (**starter - James to approve**); the rules are in `src/sim/requests.ts`.

- **Always one easy, one medium, one big** (top to bottom). Easy: an element creature at 0 or 1 level above what its eggs hatch, or win a fight. Medium: an element creature at his best level or one above, a mix, 3 fight wins, or a creature not found yet. Big: a champion (a kind not yet champion first), the next boss, a level 10, or one more Mega level for a giant on the board.
- **Pictures:** a creature with its level badge (make it); crossed swords with pips (win fights); the boss on a red disc with a sword; a dark shape with "?" (find it); a creature wearing the crown (champion); a giant with a gold star showing the number his badge will have (feed him). A small picture at the corner is the reward: a coin, a lucky egg, or three.
- **Always possible.** A wish that can no longer come true (the eggs have passed it, the giant was sold) is quietly replaced. Before Thumpadon is found nothing asks about giants. The three are never alike, and a friend never asks the same thing twice running.
- **Only what is done after he asked counts:** merging, mixing, hatching, buying, champions, feeding and won fights. One action may serve several friends.
- **The card:** a tap on an unfinished friend shows the wish large, how to make it (the board's sword button for fights), pips when it takes more than one, the reward, a close button and a swap button for a different wish. A tap outside closes.
- **Finished:** a big green tick and one happy hop. It waits for ever. A tap collects: the coins fly to the counter, lucky eggs to the nest, and a new friend slides in. Easy pays one win's coins at his fight level; medium one win's coins and a lucky egg; big five wins' coins and three lucky eggs.
- **A new player** meets them one at a time, after 3, 6 and 9 merges. A save that was already well along has all three at once.
- **Saved** with the action that caused it: `requests`, `requestsDone` (lifetime count, for later features) and `friendMerges`. The play log marks every 5 done. The grown-up menu's "Finish requests" completes all three.

## 10. Players and saves

Each child is a face with a colored ring and has their own save. Saves are encoded with a checksum and a last-good copy, saved on every change (ported from Leafguard). Fields added later get defaults when an older save loads (`lastGift`, since 0.0.047: `''`, and anything but a real `YYYY-MM-DD` date reads as `''`). Storage names all start with `sprout-and-spark` because every game shares the same origin.

## 10b. Title screen, settings and the grown-up menu

Boot always shows the **title screen** (`TitleScene`); there is no separate player picker any more.

- **Look.** The painted meadow (`bg/title.jpg`: four element babies round a glowing egg). "Sprout & Spark" in big chunky cream-and-brown lettering in the sky, bobbing gently. That title and the numbers are the only text kids see.
- **Faces.** One round face button per saved player (the same ring art as the board's face button); tap one to make them current and go to their board. A "+" circle (while there are fewer than 4 players) shows the four element faces to choose from, with an X to cancel; choosing one makes a new player and starts.
- **Play.** A big wooden Play button (a triangle on the wooden disc, 220 wide). It continues the current (last) player. With nobody saved yet it makes the first player with the first face and goes to the board.
- **Layout.** Title at the top, the face row and Play along the bottom (faces to the left of Play) so the egg and babies stay clear. Settings gear top-right. Small version tag bottom-right.
- **Back to the Arcade.** A round wooden house button in the top-left, shown ONLY when the game was opened from the Arcade Hub. It goes to the hub address, the one external link the game has (the same as the other arcade games). The test is `cameFromHub(referrer, search, stored)` in `src/platform/hub.ts`: true for `?from=hub` in the address, a referrer containing `/arcade-hub`, or the session flag `ss-from-hub` = `1` (set when detected, so it survives the auto-update reload). The hub should open the game with `?from=hub`.
- **From the board.** The top-left face button now goes to the title screen (that is where players are switched or added). A small gear button in the right column (above the shop) opens Settings.

### Settings

A wordless wooden panel (opened from the title gear or the board gear). Three big round buttons: **faces** (switch player: goes to the title screen), **speaker** (sound on/off) and **note** (music on/off), each with a green tick (on) or a red slash (off). X closes it (back to where it was opened). The switches are stored on the device under their own key (`src/save/settings.ts`), apart from every player's save. `toggleSetting` tells the audio layer at once (see Sound).

### Grown-up debug menu

Hidden from kids: five quick taps (within 2 seconds) on the version tag on the title screen open it. Each tap is counted when the finger lifts, and only for a press of at most 0.6 s. Plain text labels (it is for a parent). All changes go through the save store for the current player and keep the save valid (`migrateSave`). Buttons: +100 and +1000 coins; +5 lucky eggs; Gift again; fight level -, +, and +10; unlock the whole book (every element at levels 1 to 10 and every mix at the book's stage levels, plus every element's best level at the top); fill the board with a chosen element at a chosen level; and reset the current player's save, which needs a hold of about 1.5 seconds. Close goes back to the title screen. The pure parts are in `src/save/debug.ts` and `src/save/debugTaps.ts`.

### Grown-up screen, event log and play log (since 0.0.048)

**Hold** the version tag on the title screen for 3 seconds to open the grown-up screen (`GrownUpScene`). A short hold does nothing, and holding never counts as one of the five debug taps. Plain text for a parent: one column per player with total time played, today, the last 7 days, the number of creatures found, and the latest milestones ("Thumpadon: after 1 h 12 min"). Buttons: **Share log**, **Clear log** (hold 1.5 s; clears both logs) and **Close**. Nothing is ever sent by itself; the game makes no network use for this.

**Play log** (`src/save/playLog.ts`, its own IndexedDB `sprout-and-spark-playlog`, not part of the game save), for tuning the pace. Players are only "player 1", "player 2" and so on.

- **Active time:** counted per player and per local day, only on the game screens (board, fight, book, map, shop, settings), only while the page is visible and within 60 s of the last touch.
- **Milestones,** the first time each happens, as active seconds played so far and the date: each creature kind and level found, each fight level that is a multiple of 5, each board growth, the first champion of each kind, each giant found, each giant's Mega level, every 5 friend requests done. They are read from the save each time it is written.
- Progress already in a save when the log first sees it is marked "before the log". So is current progress after Clear log. Changes made with the debug menu are marked as made by grown-up tools and are left off the screen. Resetting a player's save does not forget their milestones.

**Event log** (`src/platform/log.ts` and `diagnostics.ts`, IndexedDB `sprout-and-spark-log`, the last 2000 lines): launch with version and device facts, scene changes, a frame summary per scene visit (average fps, worst frame, frames over 50 ms; also written when the page is hidden) with the number of save writes in it, failed save writes, errors, unhandled rejections, console errors and warnings (at most 2 errors a second), page hide and show, and lost graphics context. Taps are never logged. Web site addresses and email addresses are cut out of every line.

**Share log** makes one text file (header, play log, event lines; no names and no save contents) for the iPad share sheet, falling back to a download and then to copying. `node tools/read-log.mjs <file>` summarizes it.

## 10c. Sound

Sound effects are recorded clips made with ElevenLabs; the two music loops are CC0 tracks from OpenGameArt (`external` in `data/sounds.json`, so `make-sound.mjs` never regenerates them; credits in `CREDITS.md`) (`public/audio/`, listed in `public/audio/manifest.json`, requested from `data/sounds.json` by `tools/make-sound.mjs`; see `tools/SOUND.md`), played through WebAudio (`src/audio/`). Every cue and both tunes also exist as small synthesized versions that play automatically when a clip is missing, still loading or fails to decode. Nothing plays until the first tap (iPad rule); the audio context is resumed when the page comes back to the front and sleeps while it is hidden. The **sound** switch mutes the effects; the **music** switch stops or starts the music at once. Both are read from the stored settings at start. Clips load lazily after the first tap, and the PWA caches `*.mp3` for offline play.

- **Music.** Two CC0 instrumental loops (`meadow` ~2 min, `battle` ~1 min, normalised to -18 LUFS, played with `loop = true`; synth fallback is a 16-bar music-box tune): `meadow` (slow, sunny) for Title, Board, Shop, Book, Map and Settings, and a bouncier `battle` for the fight. A change of tune crossfades; moving between scenes that share a tune does not restart it.
- **Cues** (short and soft): tap/pick-up, drop, merge (one clip, playback speed rises 1.0 to 1.6 with the result level 1 to 10; mix the same), mix (sparkly two-tone), champion fanfare, egg hatch (crack and pop), lucky sparkle, buy (coin clink), sell (coins into the pot), not-enough/full/no-match (soft low boop), fight shot (one whoosh, speed bent per element), hit (soft thump), fight win (happy jingle), fight lose (gentle descending), menu button, book page turn.
- The pure parts (notes to frequency, merge pitch per level, step timing, the scene to tune map) are tested in `tests/audio.test.ts`.

## 11. Kid rules

No ads, purchases, accounts, trackers, streaks, pressure timers, loot-box feel or reading. Touch targets at least 110 world units. Original names and art only.

## 12. Left to the builder (decided in the beads, James approves)

Grid growth details, the enemy curve numbers, creature art and names, the sound, and how a hybrid is drawn at each level.

## 13. Worlds

(Starter - James to approve.) The game holds several worlds as data (`data/worlds.json`) and art. **World 1, Meadow** (fire, water, earth, air) is everything above, unchanged. **World 2, Snowy Peaks** (ice, water, earth, air) can be played but is reached only from the grown-up menu's "World" button until the Big Hatch is built.

- **One world at a time.** A world has its four elements, the mixes whose two elements are both in it, and the giants whose parents can both be made there. `worldView` (`src/data/worlds.ts`) cuts the loaded data down to that, and board, fights, eggs, shop, book and map read the view. Elements, creatures, mixes and journal texts of every world sit together in the usual data files.
- **Ice** takes fire's place: on the strength wheel water > ice > earth > air > water, and in every enemy team (same levels and power). Ice mixes: ice + water = **Slush**, ice + earth = **Yeti**, ice + air = **Aurora**. The ten ice creatures: Flake, Shiver, Snowball, Waddle, Frostkit, Tusker, Snowpaw, Frostwing, Frostmammoth, Blizzard Bear.
- **Giants in Snowy Peaks:** Tidal, Grove and (from the two) Prism, for players who have found Thumpadon. A world's own unlock giant is `unlockGiant` in `worlds.json`; Snowy Peaks has none yet (a new ice giant comes later).
- **Look:** the board, settings over the board and book use the world's board background (`bg/board_snow.jpg`); the other screens are the same everywhere.
- **Save:** `world` (where the player is, default 1) and `worldsSeen` (the furthest reached). Unusable values are world 1; a number past the last world is the last. The collection, best levels, champions, Mega levels, coins and fight level are shared by all worlds.
- **Book:** shows the current world's pages. Once a second world is reached, a round button beside the back arrow (that world's first creature inside two turning arrows) flips to its pages. Before that nothing hints at it.
- **Changing world** in the grown-up menu clears the creatures that cannot exist there off the board (the book keeps them) and sizes the board for the fight level.

## The Big Hatch (0.0.051)

- **The rainbow egg** stands in the daily gift's place (after the gift is taken) once this world's own giant is found and a fight level above `eggAbove` (50, `data/hatch.json`) is reached. It waits for ever. The last world has none.
- Tapping it opens the `Hatch` scene: the next world behind frost, the big egg, and pictures of what he gets. Only holding the egg 1.5 seconds hatches it; letting go or sliding off closes the cracks. The arrow goes back with nothing changed.
- **Kept:** found creatures, champions, Mega levels, stars, lucky eggs, requests done. **Starts again:** board, best levels, coins, fight level, the three wishes (`src/save/hatch.ts`).
- **He gets** (per world, in `data/worlds.json`, starters - James to approve): creatures that fight twice as hard, a 4 x 4 first board, eggs one level below his best, and a baby giant by the nest. Baby Thumpadon makes every egg tap hatch two eggs when there is room.
- **Safe:** the whole old save is written as `<player>.beforehatch` before the new one (`SaveStore.hatch`). "Undo hatch" in the grown-up tools goes back to it once; what was played since is then lost. "Rainbow egg" makes the egg appear.
- The egg picture is made by `tools/make-rainbow-egg.py`.

## Fair fights (0.0.052, James: "Go for it")

This replaces the older enemy strength numbers above from fight level 4 on.

- **The curve** (`data/fightcurve.json`) says how strong the whole enemy team is at each normal fight level: 90 at level 5, 1,100 at 10, 10,000 at 20, 15,000 at 50, 30,000 at 100. Boss teams and giant bosses are 1.5 times that. The teams keep their creatures and shapes; their levels and power move to fit.
- **Later worlds** have enemies `enemies` times as strong (`data/worlds.json`, 2 in Snowy Peaks), growing into it over the first 20 fight levels, so the reward of the Big Hatch is felt first.
- **Snowy Peaks eggs (0.0.055, James: "level 6 creatures should be more rare"):** eggs stop at level 6 and come in three levels, 57% / 29% / 14% from low to high (4, 5, 6 once his best is 7), a lucky one a level better. 40% of plain eggs match a creature on the board that has no partner, so the board does not clog. Enemies there are half as strong after fight level 5 (`eggs` and `curve` in `data/worlds.json`). The Meadow is unchanged: with these eggs 2 of 5 simulated players needed over 80 minutes for Thumpadon. A shop egg is still always the best level an egg can be. 24 simulated snow players: Frostadon after about 18 minutes for 21 of them; the other 3 filled the board with mixes and waited 67 to 94 (with the full-board rescue 2 of those take about 45, one still very long).
- **Matching eggs in Snowy Peaks (0.0.058, James's OK):** when no two creatures on the board match, the next plain egg is the partner of one of them (`matches` in `data/worlds.json`), as Baby Frostadon does in later worlds. Baby Thumpadon's two eggs a tap had filled the board with mixes: of 48 simulated players 15 waited over an hour for Frostadon, now none (median 14 minutes); fights lost went from 15% to 6%.
- **Kindness:** each loss in a row takes 12% off that same fight, down to 5% of it at the least (0.0.054; 30% could still be too much for a nearly empty board); a win puts it back. The tug-of-war bar shows it. The count is `losses` in the save. A loss still gives a lucky egg.
- Checked by the simulated player (`tests/full-game.test.ts`): his team is 1 to 4 times the enemy and never loses more than 6 in a row.

## Crystal Cave, world 3 (0.0.056)

- **Elements:** fire, water, crystal (in earth's place), air. Wheel: water > fire > crystal > air > water. Reached with the rainbow egg of Snowy Peaks.
- **Creatures:** Twinkle, Jewel, Shimmershell, Quartzy, Echo, Rollo, Crystalhorn, Gemhorn, Tricerajewel, Diamond Lion. **Mixes:** crystal + fire = Opal, + water = Pearl, + air = Glimmer.
- **Giants:** **Gemadon** (`thumpadon_crystal`: crowned Diamond Lion + crowned Opal) must come first; then Tidal, Storm and Prism. His attack bursts purple crystals out of the ground (`gems`).
- **Numbers** (starters): his creatures and the enemies are twice Snowy Peaks'; eggs, first board and enemy curve are the same as there. 24 simulated players: Gemadon after about 20 minutes of nonstop tapping for 22 of them, 82 for the 2 who filled the board with mixes; about 1 fight in 5 lost, never more than 4 in a row.
- **Baby Frostadon** comes along by the nest. When no two creatures on the board match, the next plain egg is the partner of one of them (`bringsMatch`).
- Art: painted on green instead of magenta (purple creatures), cut by the same tools (`key_green` in `tools/_cutlib.py`).

## Moonlight Jungle, world 4, and Dino Volcano, world 5 (0.0.057)

- **Moonlight Jungle:** fire, water, earth, moon (in air's place). Wheel: water > fire > earth > moon > water. Creatures: Moonseed, Glimbug, Hopper, Bushy, Hoot, Snuffle, Stripes, Shadowpaw, Silverback, Moon Tiger. Mixes: moon + fire = Lantern, + water = Mooncroc, + earth = Mushroom. Giants: **Lunadon** (`thumpadon_moon`: crowned Moon Tiger + crowned Mooncroc) first, then Thumpadon, Grove and Prism.
- **Dino Volcano:** fire, dino (in water's place), earth, air. Wheel: dino > fire > earth > air > dino. Creatures: Pip, Zip, Bonk, Frilly, Toot, Tank, Spike, Dash, Longneck, King Rex. Mixes: dino + fire = Spino, + earth = Fossil, + air = Ptero. Giants: **Volcadon** (`thumpadon_dino`: crowned King Rex + crowned Spino) first, then Thumpadon, Storm and Prism.
- **Babies:** Baby Gemadon adds a quarter (`buddyCoins` in `data/hatch.json`) to the coins of every win. Baby Lunadon turns a beaten boss into a lucky egg. The babies stand in one row on the open ground at the bottom right, off the board (James, 0.0.061); from six on in two rows where that makes them bigger (0.0.065).
- **Numbers** (starters): each world is twice as strong as the one before, creatures and enemies alike; eggs, first board and enemy curve are Snowy Peaks'. 48 simulated players per world, now with the babies' powers: the first giant after about 14 minutes of nonstop tapping (at most 20), the end of the world after about 34, about 6% of fights lost, nobody stuck. The older numbers for Snowy Peaks and Crystal Cave left the babies out. With Baby Thumpadon, 15 of 48 get stuck for an hour in Snowy Peaks (open question).

## Starry Sky, world 6 (0.0.064)

- Fire, water, star (in earth's place), air. Wheel: water > fire > star > air > water. Creatures: Twinkle, Blip, Astro, Starbun, Orbit, Planetoo, Starhorn, Nova, Big Bear, Galaxy Dragon. Mixes: star + fire = Comet, + water = Jellystar, + air = Pegastar. Giants: **Cosmodon** (`thumpadon_star`: crowned Galaxy Dragon + crowned Comet) first, then Tidal, Storm and Prism.
- **Baby Volcadon** (from Dino Volcano's rainbow egg) adds one lucky egg (`buddyWishEggs` in `data/hatch.json`) to every wish a friend gets, on the card and in the pay.
- **Numbers** (starters): twice as strong as Dino Volcano, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 14 minutes of nonstop tapping (at most 17), the end of the world after about 34 (at most 36), 5.6% of fights lost, nobody stuck. Without Baby Volcadon's power it is the same within a minute.
- Art: painted on green; turquoise inside a creature is kept (`KEEP` in `tools/cut-world-art.py`).

## Robot City, world 7 (0.0.065)

- Fire, water, earth, robot (in air's place). Wheel: water > fire > earth > robot > water. Creatures: Beep, Scout, Buzz, Zippy, Turbo, Clamp, Jetwing, Prowler, Big Steel, King Mech. Mixes: robot + fire = Rocket, + water = Subbot, + earth = Digger. Giants: **Robodon** (`thumpadon_robot`: crowned King Mech + crowned Rocket) first, then Thumpadon, Grove and Prism. - **Baby Cosmodon** (from Starry Sky's rainbow egg) opens every fight with one big stomp that takes 15% (`buddyStomp` in `data/hatch.json`) of every enemy's full health. He hops in, stomps and hops out; the attacks wait for him.
- **Numbers** (starters): twice as strong as Starry Sky, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 13 minutes of nonstop tapping (at most 20), the end of the world after about 33 (at most 34), 3.4% of fights lost, never more than 3 in a row. Without the stomp 5.8% lost, with 10% 4.2%, with 25% 3.1%; the times stay within about a minute.

## Sugar Hills, world 8 (0.0.066)

- Fire, candy (in water's place), earth, air. Wheel: candy > fire > earth > air > candy. Creatures: Sprinkle, Gumdrop, Jellybean, Mallow, Lolly, Taffy, Waffles, Cocoa, Peppermint, Sundae Unicorn. Mixes: candy + fire = Toffee, + earth = Cookie, + air = Cotton. Giants: **Sugadon** (`thumpadon_candy`: crowned Sundae Unicorn + crowned Toffee) first, then Thumpadon, Storm and Prism.
- **Baby Robodon** (from Robot City's rainbow egg) makes eggs lucky 3 times in 10 instead of 2 (`buddyLuck` 0.1 in `data/hatch.json`), from the egg button and the shop.
- **Numbers** (starters): twice as strong as Robot City, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 13 minutes of nonstop tapping (at most 17), the end of the world after about 33 (at most 34), 2.8% of fights lost, never more than 3 in a row. Without Baby Robodon: 15 minutes (at most 20), 3.6% lost.
- Art: painted on green.
- Seven baby giants stand in two rows that overlap a little where the screen is low.

## The Moon, world 9 (0.0.067)

- Fire, water, earth, space (in air's place). Wheel: water > fire > earth > space > water. Creatures: Nibbles, Chirp, Clacker, Astropup, Moonmoth, Wheelie, Captain Cat, Moondeer, Jet Eagle, Silver Dragon. Mixes: space + fire = Meteor, + water = Astro Seal, + earth = Crater. Giants: **Astrodon** (`thumpadon_space`: crowned Silver Dragon + crowned Meteor) first, then Thumpadon, Grove and Prism. The id is `space` because `moon` is Moonlight Jungle's.
- **Baby Sugadon** (from Sugar Hills' rainbow egg) takes a quarter (`buddySale` in `data/hatch.json`) off every price in the shop. The cheapest things still cost 2.
- **Numbers** (starters): twice as strong as Sugar Hills, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 14 minutes of nonstop tapping (at most 20), the end of the world after about 33 (at most 34), 3.1% of fights lost, never more than 3 in a row. The simulated players do not shop, so the sale does not change these.
- With eight or more baby giants by the nest they overlap a little.

## The Sun, world 10 (0.0.068)

- Sun (in fire's place), water, earth, air. Wheel: water > sun > earth > air > water. Creatures: Glint, Peeps, Basker, Honey, Marigold, Lookout, Dune, Goldhorn, Sunmane, Sun Griffin. Mixes: sun + water = Sunfish, + earth = Sunflower, + air = Flare. Giants: **Solardon** (`thumpadon_sun`: crowned Sun Griffin + crowned Flare) first, then Tidal, Grove and Prism.
- **Baby Astrodon** (from the Moon's rainbow egg) doubles the coins for a sold creature (`buddySell` in `data/hatch.json`).
- **Numbers** (starters): twice as strong as the Moon, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 13 minutes of nonstop tapping (at most 17), the end of the world after about 32 (at most 34), 3.0% of fights lost, never more than 2 in a row. The simulated players sell rarely if ever, so the baby does not change these.

## Mars, world 11 (0.0.069)

- Fire, water, mars (in earth's place), air. Wheel: water > fire > mars > air > water. Creatures: Zig, Pogo, Rusty, Tumble, Burrow, Pincer, Rusttail, Dunehorn, Canyon Hawk, Ruby Dragon. Mixes: mars + fire = Rover, + water = Martian, + air = Saucer. Giants: **Marsadon** (`thumpadon_mars`: crowned Ruby Dragon + crowned Rover) first, then Tidal, Storm and Prism.
- **Baby Solardon** (from the Sun's rainbow egg) leaves a lucky egg after every third fight level won (`buddyEvery` in `data/hatch.json`).
- **Numbers** (starters): twice as strong as the Sun, eggs, first board and enemy curve the same. 48 simulated players: first giant after about 13 minutes of nonstop tapping (at most 19), the end of the world after about 32 (at most 34), 2.9% of fights lost, never more than 3 in a row. The simulation leaves this baby's eggs out, so they can only make it a little easier.

## Harder worlds and first eggs (0.0.070, James, 2026-12-29)

- **Why they were not getting harder:** `strength` doubles his creatures and the enemies doubled with it, so the two cancelled, and each new baby giant made it easier. The "twice as strong" in the world sections above means both sides.
- **Now** `enemies` in `data/worlds.json` is `strength` plus 12% of it for each world after Snowy Peaks (Crystal Cave 1.12 times, Mars 2.08 times). A starter number. 48 simulated players: a world takes 34 minutes of nonstop tapping at Snowy Peaks and 41 at Mars, fights lost rise from 6% to 23%, never more than 4 in a row, nobody stuck. The per-world numbers above are from before this.
- **Eggs:** from Snowy Peaks on, a lucky egg is never above the best he has made of that element in that world, so a new world starts at level 1. Saved lucky eggs wait until every element has reached level 2.

## Longer worlds (0.0.071, James, 2026-12-29: a map was being beaten in 10 minutes)

These starter numbers replace the egg, shop, curve and rainbow egg numbers above.

- **Why so fast:** the shop sold anything he had ever found, so on a new map level 10s of the shared elements were a few fights' coins away.
- **Shop:** an element up to two levels under his best of it in this world; a mix one level under the lower of its two elements. Prices are 3 times the sell price (was 2), which also closes a loop where Baby Sugadon and Baby Astrodon together paid out more than a creature cost.
- **Eggs:** a plain egg is level 5 at the most on every world, a lucky one 6. Every world, the Meadow too, now hatches a partner when nothing on the board matches.
- **Enemies:** the curve is 0.4 as high (the Meadow 0.5) to go with the lower eggs; `enemies` still climbs 12% a world.
- **Rainbow egg:** fight level above 100.
- **Measured** with a simulated player who also shops: a world takes 66 to 78 minutes of nonstop tapping (was about 10 for Anakin), 8% of fights lost on Snowy Peaks and 23% on Mars, nobody stuck. The high creature levels come more slowly: see the known failures in `tests/pacing.test.ts`.

## Visiting worlds and achievements (0.0.072, James, 2026-12-29)

- A gold cup on the map (under Giant Valley's button) opens every world he has reached. A tap on a world's picture goes there.
- Each world keeps its own board, coins, fight level, best levels and friends (`places` in the save, `src/save/places.ts`). Found creatures, champions, Mega levels, stars, lucky eggs and babies go with him. A world hatched past before this version starts fresh when he goes back.
- The rainbow egg only appears in the furthest world he has reached.
- A tap on the strip under a world shows its achievements (`src/save/achievements.ts`): each kind's characters found of all, a crown when he has made its champion, and the giants. 100% needs all of it; then the world wears a gold star.

## Lost worlds given back (0.0.074)

- A world left before 0.0.072 kept no board. On going there (or if he is standing in it), a finished world at fight level 50 or lower gets one of the highest level of each kind he found there and its giant, best levels to match, and fight level 51. Coins and anything on the board stay. `restoreLost` in `src/save/places.ts`; it happens once.

## Saturn, world 12 (0.0.075)

- Fire, saturn (in water's place), earth, air. Wheel: saturn > fire > earth > air > saturn. Creatures: Ringling, Twirly, Skates, Hoops, Lilac, Roundy, Velvet, Halo Stag, Skyray, Amethyst Dragon. Mixes: saturn + fire = Fire Ring, + earth = Geode, + air = Nebula. Giants: **Ringadon** (`thumpadon_saturn`: crowned Amethyst Dragon + crowned Flame Monarch) first. It is the last world for now, so it has no rainbow egg.
- **Baby Marsadon** (from Mars's rainbow egg): a beaten boss pays `buddyBoss` (2) times the coins.
- **The nest** shows the ten newest babies; all of them still help, and all are in Giant Valley.
- **Numbers** (starters): strength 2048, enemies 4506 (12% more than the step before), eggs, first board and enemy curve as the other later worlds. 48 simulated players: first giant after about 21 minutes of nonstop tapping (at most 25), the end of the world after about 80 (at most 83), 25% of fights lost, never more than 5 in a row, none stuck.

## Giant Valley (0.0.053)

- A round button with his first giant's picture, top right on the map, opens the `Valley` scene. It is not there before the first giant is found.
- **Who lives there** (`src/render/valley.ts`): every giant found in any world, with the look of his best Mega level; every kind of champion made, with a crown; the baby giants; and one small creature he has found for every 3 wishes granted, up to 30. Nothing in the valley is ever lost by a Big Hatch.
- A finger slides along the valley. Tapping a giant makes him roar and stomp by turns, the screen shakes a little and the small ones near him hop. Anybody else jumps when tapped. It changes nothing in the save.
- Decorations he can place are not built yet.
