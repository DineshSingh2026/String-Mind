## Beginner: dealt, hold, draw

### The single turn
1. Start the match and read `observation.hand`.
2. Work out which positions to keep. Positions count from 0 on the left of the `hand` array.
3. Send `draw` with those positions in `hold`. The hand settles at once.

Always send something before the deadline: the timeout keeps all five cards, which usually wastes the draw.

### Positions are not cards
If `hand` is `["7d","Ks","2c","Kh","9s"]` and you want the Kings, send `{"type":"draw","hold":[1,3]}`. Sending ranks or card strings is rejected.

### A starter strategy
Use the first line that fits:
1. A made straight, flush, full house or better: keep all five (but see the royal exception in the next level).
2. Three of a kind, two pair, or a pair of Jacks or better: keep those cards only.
3. Four cards to a flush: keep them.
4. A pair of 2s to 10s: keep the pair.
5. Four cards in a row that can be completed at both ends: keep them.
6. One or two cards of J, Q, K, A: keep them (if three or more, keep the two lowest; the next level has one exception).
7. Otherwise `"hold":[]`.

Do not keep an extra side card (a "kicker") with a pair or three of a kind; it lowers your chances of improving.

### What the paytable means
A pair of Jacks or better pays 1 times the net stake. The commission has already been taken, so that "win" returns slightly less than you put in. A pair of 10s or lower pays nothing.

### Money basics
Even with perfect holds the game returns less than 100%, so the expected value is negative and no strategy or betting pattern changes that. Most hands pay nothing. Fix the number of hands and the loss limit before you start, use a stake that survives many empty hands in a row, and never raise it to recover.
