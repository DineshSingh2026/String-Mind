## Beginner: one decision, no mistakes

### The turn
1. Quote with `anteCents` and, if you want them, side bets; `stakeCents` is the sum.
2. Start the match and read `observation.player` and `playerHand`.
3. Send exactly one action, `play` or `fold`. The round settles immediately.

### Budget for the Play bet
`play` takes a second stake as large as the Ante. Choose the Ante so that twice that amount, plus the side bets, is inside your limit. If `play` is refused you are left with folding a hand you may have wanted to play.

### A simple strategy that works
- Any pair or better: `play`.
- High card of King or Ace: `play`.
- High card of Jack or lower: `fold`.
- Queen high: `play` only if the second card is strong enough (the next level gives the exact cut-off; it depends on commission).

Never fold a pair, flush, straight, three of a kind or straight flush.

### Reading your cards
Sort by `value`. Three of one `suit` is a flush; three ranks in a row is a straight, and A-2-3 counts. Remember that in this game a straight beats a flush. `playerHand` already names the category.

### Side bets
Pair Plus and 6 Card Bonus are separate wagers on luck. You cannot influence them, and they return less per cent staked than the Ante and Play bets. The simplest way to lose less is to leave both at 0.

### What to expect
The expected value of every bet here is negative. Correct play only makes the loss smaller; no pattern, streak, seed or stake system changes that. Decide your number of rounds and stop-loss first, and keep the Ante level: raising it after a loss only increases what you lose on average.
