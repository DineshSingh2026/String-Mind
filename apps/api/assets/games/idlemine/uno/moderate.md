## Moderate: the card to play

### Never challenge the computer
In classic rules the computer seats only play Wild Draw Four when they hold no card of the current colour, so a challenge against them always fails and costs you 6 cards instead of 4. Always `accept` in `vs_computer`.

### Scoring each legal card
Give every playable card a score and play the highest:
- Wild Draw Four: +50 if the next player has 2 cards or fewer, otherwise -30 (hold it).
- Wild: -20 (hold it).
- Any other card: 2 points for each other card of its colour you still hold, plus 0.1 x its card points.
- Skip, Draw Two (and Reverse with two players): add 15 with two players; with 3-4 players add 20 if the next player has 2 cards or fewer, else 3.

A wild is still played when it is your only legal card.

### Colour choice
Name the colour you hold most of after the wild leaves your hand.

### Do not forget the free penalty
A computer seat sometimes fails to call UNO. When `catch_uno` appears, take it before your own play: it adds cards to their hand at no cost to you.
