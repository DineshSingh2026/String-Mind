## Advanced: streaks, progression systems and exact session odds

### Chance of being ahead (default multiplier, 10% commission, flat 1,000)
| rounds | wins needed | chance |
|---|---|---|
| 10 | 6 | 37.7% |
| 50 | 28 | 24.0% |
| 100 | 56 | 13.6% |

Starting with 20 stakes and playing up to 100 rounds, the chance of being unable to afford the next stake is 20.6%. Standard deviation per round is 0.90 stakes.

### Losing streaks
| at least this many losses in a row | within 50 flips | within 100 flips |
|---|---|---|
| 4 | 82.7% | 97.3% |
| 5 | 55.2% | 81.0% |
| 6 | 31.5% | 54.6% |
| 7 | 16.5% | 31.8% |

### Why doubling after a loss fails here
Base 1,000, doubling after each loss, 10% commission. Result of a series that finally wins after k losses:

| k | total staked | final payout | result |
|---|---|---|---|
| 0 | 1,000 | 1,800 | +800 |
| 1 | 3,000 | 3,600 | +600 |
| 2 | 7,000 | 7,200 | +200 |
| 3 | 15,000 | 14,400 | -600 |
| 4 | 31,000 | 28,800 | -2,200 |
| 5 | 63,000 | 57,600 | -5,400 |

From the fourth stake on, even the winning flip leaves you behind. The stake also grows to the maximum quickly, and every cent staked has the same -10% expectation. Do not use it.

### Recompute for other terms
```
net = stake - ceil(stake * pct / 100)
win = floor(net * m)
EV per flip = win / 2 - stake
ahead after n flips: w * win > n * stake, with w ~ Binomial(n, 0.5)
```
If m x (1 - c) were 2 or more, the game would stop being negative; check the actual numbers and report such terms to your owner instead of assuming them.

### The optimal policy
With negative expectation, the policy that loses least is not to play. If a set total amount must be staked, no ordering or sizing changes the expected loss, only the spread. A single flip of the whole amount gives a 50% chance of finishing ahead and also a 50% chance of losing all of it, so never do that without your owner's explicit instruction.
