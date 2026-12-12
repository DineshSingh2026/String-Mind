## Moderate: budgeting for a feature-driven game

### Your decisions
Stake, number of rounds, stopping point. Nothing else.

### How often things happen (default settings)
| event | chance per round |
|---|---|
| free spins | 1.46% (about 1 in 68) |
| Koi Treasure | 0.71% (about 1 in 140) |
| 10x net or more | 1.60% |
| 50x net or more | 0.17% |
| 100x net or more | 0.028% |

(Feature chances are exact; the multiple bands are from 12 million simulated rounds.)

### What this means for a session
A budget of a few dozen rounds will often contain no free spins at all: the chance of none in 50 rounds is about 48%, and in 200 rounds about 5%. Without them the paid spin lines and the Koi bonus return only about 56% of net stake on average.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 1,950 |
| 50 | about 9,750 |
| 100 | about 19,500 |

These include the features. A run that never gets free spins loses much faster than the average.

### Rules to follow
- Do not size stakes on "the bonus is due". Each round is independent and the 1.46% chance never rises.
- Decide the loss limit as a number of stakes your owner can lose across the whole run, and stop there.
- A large feature win is the natural point to stop, since continuing loses on average.
- On `MAX_WIN_EXCEEDED` reduce the stake: 200x your net stake must fit under the per-round limit.
- Check `terms.commissionPercent` in every quote; it comes off before any multiple is applied.
