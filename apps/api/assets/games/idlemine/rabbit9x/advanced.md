## Advanced: exact math of coverage and sessions

### Per round (equal bets, 9x, 10% commission)
Expected return is 81% of the stake for every k.

| k | standard deviation, in stakes |
|---|---|
| 1 | 2.43 |
| 2 | 1.62 |
| 3 | 1.24 |
| 5 | 0.81 |
| 9 | 0.27 |
| 10 | 0 (a fixed 19% loss) |

### Chance of being ahead (exact, same k every round)
| k | 10 rounds | 50 rounds | 100 rounds | cannot cover a stake within 100 rounds, starting with 20 |
|---|---|---|---|---|
| 1 | 26.4% | 23.0% | 19.8% | 68.9% |
| 2 | 32.2% | 18.6% | 13.1% | 63.9% |
| 3 | 35.0% | 14.1% | 5.3% | 60.1% |
| 5 | 17.2% | 6.0% | 1.1% | 55.5% |
| 9 | 0% | 0% | 0% | 41.7% |

Here "20 stakes" means 20 times that row's own round stake.

### Interpretation
- One burrow keeps the best long-session chance of finishing ahead, and the smallest cost per round at the minimum bet.
- Wider coverage loses more reliably: its low swing is not safety.
- Splitting a given total over more burrows changes the swing only, never the 81%.

### Break-even
A fair game would need multiplier x (1 - commission) = 10, that is 11.11x at 10% commission. The default is 9x.

### Recompute for another multiplier m
```
net  = stake - ceil(stake * pct / 100)
part = share of net on each burrow (floor, spare cents in order)
return of stake = sum floor(part_i * m) / 10 / stake
profit on hit i = floor(part_i * m) > stake
```
With equal bets, a hit profits only while k is less than m x (1 - commission).

### Rounding
With m = 9 and whole-cent parts there is no payout rounding. A net that does not split evenly over k burrows gives some burrows one cent more.

### Systems
Following or avoiding the last burrow, rotating numbers and doubling after misses add no information; doubling only adds money at a negative expectation.
