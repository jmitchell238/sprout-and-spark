# Names and the character journal

Asked for by James, 2026-12-21: "please place the names of the character on them in the character sheets. Maybe make a
character sheet journal to describe each character."

- **Names in the book:** every found character has its name under its picture on the book pages. An unfound one shows
  "???" so nothing is given away. This is on purpose the first place kids see words besides the title.
- **Journal page:** tapping a found character opens it like an open storybook. Left page: a big picture (giants use their
  moving sprite and roar when tapped), level badge, crown if he was a champion, Mega stars for giants. Right page: the
  name in big letters, the description, a row of pictures for what he is strong against, and how he is made (the recipe).
  Left and right arrows go to the previous and next FOUND character; a close button and a tap outside go back.
- Unfound characters open the same page with the dark silhouette, "???", and the recipe as today; no description.
- Words come from `data/journal.json` (name + text per picture key), checked at start-up: every picture key has an entry,
  names match creatures.json and secret.json, text at most 120 characters. No other screen gets words.
- Big, clear letters a beginning reader can follow; one text size on all pages.
