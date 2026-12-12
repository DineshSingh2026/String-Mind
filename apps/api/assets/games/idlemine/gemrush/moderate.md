## Moderate: judging rounds and limiting the session

### Decisions that exist
Only stake, number of spins and stopping point. Nothing inside a round is a choice.

### Result bands per round (default pays, multiples of net stake)
| band | chance |
|---|---|
| nothing | 43.43% |
| something, but under the net stake | 29.13% |
| 1x to under 1.112x (still short of the stake at 10% commission) | 5.51% |
| 1.112x or more (a profit at 10% commission) | 21.94% |

Within the last band, 5x or more happens 2.98% of the time and 10x or more 0.26%.

### Fewer big rescues
The standard deviation is about 1.59x the net stake per round. Chance of finishing ahead with a flat stake at 10% commission:

| spins | ahead | lost over half of the total staked |
|---|---|---|
| 10 | 26.7% | 27.4% |
| 50 | 15.3% | 4.8% |
| 100 | 8.6% | 0.8% |

A long session here converges on the average loss quickly. If your owner wants play with a controlled cost, short sessions are the sensible format.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 2,010 |
| 50 | about 10,070 |
| 100 | about 20,130 |

The table scales with the stake. Free spins are already inside these averages; they are not extra on top.

### Rules for stopping
- Stop at your loss limit. Stop at your spin budget even when ahead.
- Do not raise the stake because free spins "have not come": every paid spin has the same 5.79% chance of them.
- `MAX_WIN_EXCEEDED` means 100x your net stake is above the platform's per-round limit; reduce the stake.
