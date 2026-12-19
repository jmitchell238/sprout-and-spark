# Sprout & Spark — design

Date: 2026-12-19. Approved in conversation by James.

## Intent
A merge game for Anakin (5, can't read well) and Tenley, played on iPad/iPhone from the Arcade Hub.
Inspired by the *genre* of merge-and-battle elemental games Anakin plays. He loves **merging**; what
he dislikes is the **grind** of building up low creatures to unlock better ones. So: merging is the
heart, it is fast and easy, and new creatures come quickly.

## Goals
- Tap-to-merge is the core loop; a new creature reveal every few merges early on.
- No grind: eggs hatch near the player's best level; climbing a level takes minutes, not hours.
- Fights are short, optional, and can't be lost in a punishing way.
- A collection book of every creature found (kids love sticker books).
- Playable with no reading.

## Non-goals
- No online play, accounts, store, or currency to save up.
- No complex battle strategy or team placement puzzles.

## Anti-goals (failure even if it works)
- Ads, purchases, timers that pressure, streaks, loot-box feel.
- Copying any existing game's name, characters, art, levels, or look. All creatures, names and art are original.
- Reading required to play.
- Grind: if reaching the next creature level takes long, that's a bug.

## Constraints
- Same stack as Leafguard: Phaser 4 + TypeScript (strict) + Vite + Vitest, installable PWA, GitHub Pages
  at `/sprout-and-spark/`, Arcade Hub tile. Pure, deterministic sim in `src/sim` (no Phaser/DOM/random/time).
- Touch targets >= 110 world units. Numbers live in `data/*.json`; balance is James's call.
- Reuse Leafguard pieces where sensible: per-player saves (encoded + checksum + last-good copy, save on
  every change), on-device log + grown-up tools (hold version tag 3 s), debug menu (5 taps), version tag.

## Approaches considered
1. **Merge board + auto-fight (chosen).** A merge grid is the main screen; a Fight button sends the team
   against a small enemy team for a ~10 s auto-battle. Matches what he loves and the genre he knows.
2. Pure merge (no fights). Simplest, but loses the "my creatures are strong" payoff and level map.
3. Merge + tower defense hybrid. Fun, but overlaps Leafguard and makes merging secondary.

## The game, as the player meets it
- **Board:** a grid (start 4x3, grows as levels go) on the bottom; enemy team shown small on top.
- **Elements:** Fire (Spark), Water, Earth (Sprout), Air. Each has levels 1..N, each level drawn as a new,
  bigger, fancier creature.
- **Tap to merge:** tap a creature; if a match (same element + level) is on the board it hops over and they
  become one creature one level higher. Drag also works. Matches glow softly.
- **Merge chains:** dropped 2026-12-19 by James. A merge joins only the two creatures chosen; a new match waits for a tap.
- **Mixes:** two different elements at the same level can mix into a hybrid (e.g. Fire+Water = Steam).
  Hybrids are found and added to the book. (Exact mix table in data; James to approve.)
- **Eggs:** one big egg button fills every empty cell with eggs in one tap. The button refills by itself;
  no coins. Eggs hatch at (best level of that element - 2), min 1. About 1 in 5 is a "lucky" egg one level
  higher, with gold sparkle.
- **Power:** each level is worth 2x the level below.
- **Fight:** big sword-picture button. ~10 s auto-battle at fast speed, skippable. Simple strengths
  (water beats fire, fire beats earth/plant, earth beats air, air beats water) shown with big effects.
  Win: stars + map progress. Too weak: a free lucky egg and try again; nothing lost.
- **Map:** levels on a world path; a boss every 10; endless levels after the hand-made ones.
- **Reveal:** the first time a creature is made, a big reveal moment, then it goes in the book.
- **Book:** pages per element showing found creatures; unfound show as silhouettes.
- **Daily gift:** one random lucky egg a day, no streak.
- **Players:** per-child saves, chosen by face.

## Left to the builder (agents, via the build plan)
Grid sizes per level, enemy team curve, exact mix table, creature count per element, art pipeline
(placeholder shapes first, painted art later as in Leafguard), sound.
