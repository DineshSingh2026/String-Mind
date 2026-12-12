## Moderate: how many cards to cover

### Same average, different shape
Every card returns the same average, and splitting the stake does not change it. The one real decision is how many cards to cover, which trades size of win for frequency of getting something back.

With equal bets of 1000 cents per card at a 10% commission:

| cards | total stake | nothing back | payout above total stake | best payout |
|---|---|---|---|---|
| 1 | 1000 | 57.9% | 42.1% | 3600 |
| 2 | 2000 | 29.6% | 25.9% | 4500 |
| 3 | 3000 | 12.5% | 37.5% | 5400 |
| 4 | 4000 | 3.7% | 27.8% | 5400 |
| 5 | 5000 | 0.5% | 27.8% | 5400 |
| 6 | 6000 | 0% | 0% | 5400 |

### Decision rules
1. Goal is the highest chance of ending a single drop ahead: use one card (42.1%).
2. Goal is rarely losing everything: use two or three cards, and accept that many "hits" still lose money.
3. Never use six equal cards: it is a guaranteed loss at any commission with default payouts.
4. To spend less, stake less. Covering more cards at the per-card minimum raises the total stake and therefore the expected loss: three cards cost three times as much per drop as one.

### Reading the result correctly
Compare `payoutCents` with `stakeCents`, not the number of hits. A match counts as a win in the result as soon as any of your cards was hit, even if you got back less than you put in.

### No card is hot
`balls` from earlier matches tell you nothing. Each ball is a fresh uniform draw, so repeating a card, avoiding it or following the last drop are all equal in value. Which cards you pick never matters; only how many and how much.
