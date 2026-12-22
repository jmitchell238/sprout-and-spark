# Mega giants and giant bosses

Approved by James in conversation, 2026-12-21 ("sure try it out"). Two updates, in order.

## Why
James's 5-year-old loves the secret giants, wants them MEGA many times over, wants to see their levels, and needs more
to do once he has them. The giants are our own original characters and keep their own names, shapes and colors.

## Update 1: Mega levels
- Drag a champion (any kind) onto a giant: the giant eats it and gains one Mega level, up to 8. Drag only, either way
  round; the giant stays where it was dropped on, or lands where the champion was. A tap never feeds a giant.
- A giant at Mega 8 eats nothing more. Two of the same giant still do not combine.
- Existing combos win first: champion + champion, and two different forms making Prism. That Prism keeps the higher
  Mega level of the two.
- Strength: base x (1 + 0.25 x mega), so Mega 8 is 3x. Selling adds one champion's price per Mega level.
- Gold level badge on the board, in fights and in the book: 10 for a new giant, then 11 up to 18.
- Look: a little bigger each level (at most 1.25x at Mega 8). 2: glowing eyes. 4: crystals blaze, sparks. 6: cracked
  glowing ground at his feet. 8: gold crown. All drawn in code over the existing sprites.
- Feeding: chomp, flash, roar, about 1 second, a tap skips it. Reaching 8 for the first time with a giant: a full
  screen entrance of at most 4 seconds, and from then on a double eruption in fights.
- Feeding sound (James's son picked it, 2026-12-21): a GIANT ROAR. It is the main sound of the feeding, louder, deeper
  and longer than the normal roar, with the screen shaking; the chomp is only a short lead-in. It gets deeper and
  bigger with each Mega level, and Mega 8 is the biggest.
- Book: eight stars under each found giant, filled up to the best Mega level reached.
- Saves: `mega` on a piece (missing means 0) and the best Mega per giant. Old saves load; bad values are clamped.
- Grown-up tools: a "Mega test" button that puts Thumpadon and three champions on the board.

## Update 2: giant bosses
- Every 10th fight level from 40 (James, 2026-12-21: more often than the first plan's 25) one wild giant stands alone, very large, in a
  darker "wild" tint. The six giants take turns. Levels that are also every-10th bosses become giant bosses.
- He attacks everybody at once with his own eruption. Strength 3x a normal level there (raised from 2x, James 2026-12-21: the bot never lost).
- A win pays three times a normal boss. Losing still gives a free lucky egg.
- He must not give the secret away: until the player has found Thumpadon, those levels stay ordinary fights.

## Rules for both
Numbers in data files, `src/sim` pure, no words on kids' screens, nothing gory, original art only, no breath beams.

## Approaches
1. Merge two equal giants to level up: simple, but Mega 8 would need 256 giants.
2. **Chosen:** feed champions. Mega 8 needs 8 champions, and it gives spare champions a use.
