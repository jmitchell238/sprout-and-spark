# The Big Hatch: exact rules

Builds section 3 of `2026-12-22-big-plan.md`. Numbers are starters for James; they live in `data/hatch.json`.

## When
- The rainbow egg appears when the player has found the world's own unlock giant (Thumpadon, Frostadon) **and** beaten a giant
  boss at fight level 50 or higher in that world. A save already past that gets the egg on its first launch.
- It stands in the daily gift's kind of place, bigger, and waits for ever. Nothing else stops: he can keep playing his world.
- The last painted world gives no egg until star ranks exist (ss-bqp.19). There he sees nothing, not a locked egg.

## How it plays
1. Tap the egg: a picture page opens. Left: his giants waving goodbye on their way to Giant Valley (they are safe). Right: the
   new world behind a frosty window, and what he gets: the buddy, a sword x2, the badge. A big egg button and a back arrow.
2. He holds the egg for about 1.5 seconds. It shakes and cracks more the longer he holds; letting go too soon only closes the
   cracks. A tap alone can never hatch it.
3. It bursts, the buddy pops out, they fly over the clouds and land in the new world. About 8 seconds, a tap skips ahead.
4. The board opens in the new world with the first eggs ready.

## What changes in the save

| Kept | Set back | New |
|---|---|---|
| found, champions, mega, stars, luckyEggs, lastGift, requests done, settings | board (empty), best levels, fight level 1, coins 0, the three requests | world + 1, worldsSeen, `hatches` + 1, `buddies` + the new one |

- Giants found are in Giant Valley for good (it is built from `found` and `mega`, so nothing needs copying).
- The whole save from the moment before is kept as `<player>.beforehatch`. The grown-up tools get "Undo the last Big Hatch".
  One write order: first the copy, then the new save, so closing the app in between never loses anything.

## What he gets
- **Strength**: every creature's fight power x2 for each hatch (x2, x4, ...). Shown in the journal numbers too.
- **Head start**: from world 2 the board starts 4 x 4 and eggs hatch 1 level below his best instead of 2. New low levels are
  still made one by one, so he misses no new creature.
- **Buddy** (one new one per hatch; all he has stand by the board, their powers add up):
  1. **Baby Thumpadon**: every egg tap hatches two eggs when there is room.
  2. **Baby Frostadon** (hatch 2): when nothing on the board matches, he brings a match every few taps.
  3. Later worlds: one big stomp in a fight; finds shinies.
- **Badge**: the world number on his face button and the title screen.

## Fights in later worlds
Enemy strength is worked out per world: the same shape of curve times the strength he has gained, so x2 feels strong in the
first ten fights and fair later. Fair fights (ss-bqp.7) sets the curve: his team should be about 1 to 2 times the enemy on normal levels and
close to even on bosses. Too weak still costs nothing and gives a lucky egg.

## Checks
- The simulated player reaches the egg in world 1 in about 45 to 75 minutes of nonstop tapping (2 to 3 hours for a child), and
  the first minute of world 2 makes more merges and more new creatures than the first minute of world 1.
- Undo, closing midway, double holds, two players, old saves, and a full board of giants are all tested.
