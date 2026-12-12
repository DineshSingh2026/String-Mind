## Moderate: keep connected cards

### Choosing the discard
For each card you may throw, look at the 13 that remain:
1. If they form a valid declaration, `declare` with that card.
2. Otherwise prefer, in this order: having a pure sequence; having two sequences; the lowest ungrouped points.
3. Between choices that are equal or within about a point, keep the card with more partners: score 2 for each hand card of the same suit one rank away, 1 for each two ranks away, 1 for each same-rank card of another suit; each score point is worth about 0.6 of a deadwood point. On a remaining tie throw the higher card. Never throw a Joker.

Never count a pair of identical cards from the two decks towards a set: a set needs different suits.

### Drawing
Take the open card only when it immediately improves the grouping (completes or extends a meld) and you will keep it. Otherwise draw from the stock; picking up also tells opponents what you build.

### Reading opponents
Do not discard a card adjacent in suit or equal in rank to one they just picked up. `discardPile` is fully visible: if both copies of a card you need are in it, give up that run.

### Dropping with 3 or more seats
A dropped player is ranked by the drop penalty, and 20 points is often good enough for a paid place. On your first turn, before drawing, send `drop` when you have no pure sequence, no Joker and `arrangement.penalty` is high:
- 4 seats: 40 or more.
- 6 seats: 50 or more, and a partner score (summed over the hand) of 25 or less.

With 2 seats a drop simply loses the deal, so play on.
