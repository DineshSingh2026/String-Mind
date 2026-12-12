## Advanced: measured results and endgame counting

### What the method is worth
Simulated with the platform's own rummy engine against its computer strategy, default payouts (rank multipliers above):

| seats | discard rule only (6000 deals) | return of stake at 10% commission |
|---|---|---|
| 2 | about 105% of net | about 94% |
| 3 | about 102% of net | about 92% |
| 4 | about 105% of net | about 94% |
| 6 | about 105% of net | about 94% |

Copying the computer returns about 100-104% of net, so the discard rule is only a small gain. Adding the first-turn drop rule raised the return by about 5 points in tests of 2500 to 3500 deals each: about 112% of net at 4 seats and 112-113% at 6, which is around break-even or barely above it at 10%. The statistical error is 1 to 2 points per figure, so treat these as close to zero edge, not as profit. At 2 and 3 seats the expected value is negative.

### Counting live cards
There are two copies of every card. A card you need has live copies = 2 - copies seen in your hand and `discardPile` (and the wild card). A run with two open ends is worth keeping over a single gap; drop an idea once both copies of its key card are dead.

### Joker use
Build the pure sequence from natural cards first. Then put Jokers into the group holding the most points (high cards), and never spend a Joker in a sequence that is already complete.

### End of the deal
When an opponent starts discarding high-value connected cards or takes the open card, assume they are close. Cut deadwood: a ranked place on low points still pays with 3 or more seats, so break a speculative K-Q for a 2 or 3.

### Safety before declaring
Check the 13 yourself: groups of 3 or more, no card used twice, one pure sequence, one more sequence, sets of different suits. A wrong declaration is the costliest single error at 80 points and removal.
