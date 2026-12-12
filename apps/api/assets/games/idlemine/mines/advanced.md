## Advanced: exact odds, variance and limits
### The formula
With 25 tiles, M mines and S safe picks:
P(S) = product over i = 0..S-1 of (25 - M - i) / (25 - i)
Multiplier = RTP / P(S). Expected payout = RTP x net stake for every M and S, before whole-cent rounding. Recompute with the live RTP and `gridSize` if they differ.

### Computed ladder (default 5x5, RTP 95%)
Each cell is chance of reaching that pick, then the multiplier.

| Picks | 3 mines | 5 mines | 7 mines | 10 mines | 15 mines |
|---|---|---|---|---|---|
| 1 | 88.00% / 1.080x | 80.00% / 1.187x | 72.00% / 1.319x | 60.00% / 1.583x | 40.00% / 2.375x |
| 2 | 77.00% / 1.234x | 63.33% / 1.500x | 51.00% / 1.863x | 35.00% / 2.714x | 15.00% / 6.333x |
| 3 | 66.96% / 1.419x | 49.57% / 1.917x | 35.48% / 2.678x | 19.78% / 4.802x | 5.22% / 18.21x |
| 4 | 57.83% / 1.643x | 38.30% / 2.480x | 24.19% / 3.927x | 10.79% / 8.804x | 1.66% / 57.23x |
| 5 | 49.57% / 1.917x | 29.18% / 3.256x | 16.13% / 5.891x | 5.65% / 16.81x | 0.47% / 200.3x |
| 6 | 42.13% / 2.255x | 21.89% / 4.341x | 10.48% / 9.063x | 2.83% / 33.62x | 0.12% / 801.2x |
| 7 | 35.48% / 2.678x | 16.13% / 5.891x | 6.62% / 14.35x | 1.34% / 70.97x | 0.0250% / 3805.5x |
| 8 | 29.57% / 3.213x | 11.65% / 8.157x | 4.05% / 23.48x | 0.59% / 159.7x | 0.0042% / 22833.2x |
| 10 | 19.78% / 4.802x | 5.65% / 16.81x | 1.34% / 70.97x | 0.0919% / 1034.1x | 0.000031% / 3105322.0x |

With 20 mines: 1 pick 20% at 4.75x, 2 picks 3.33% at 28.5x. With 24 mines: 1 pick 4% at 23.75x.

### Variance is set by the chance alone
For a plan that wins with probability p, the standard deviation of the result, in units of the net stake, is 0.95 x sqrt(1/p - 1).

| p | 88% | 77% | 50% | 29% | 10% | 1% |
|---|---|---|---|---|---|---|
| SD | 0.35 | 0.52 | 0.95 | 1.49 | 2.85 | 9.45 |

So the lowest-risk playing line is 3 mines and 1 pick, but at a 10% commission it returns less than the stake even when it wins. The lowest-risk lines that can finish ahead start just above 1 / (1 - commission).

### Losing streaks to budget for
A plan with win chance p loses n times in a row with chance (1 - p)^n. At p = 49.57%, five straight losses happen about 3.3% of the time; at p = 5.65%, twenty straight losses happen about 31% of the time. Size the budget for the plan, not for the average.

### Rounding
Payout = floor(net stake x multiplier). The loss from rounding is under one cent per match, which matters only as a share of very small stakes.

### The timeout line
A match left alone before the first pick returns the net stake, so it loses only the commission. That is a better average than any pick, and not starting a match at all is better still: it costs nothing. No tile choice, target or staking system turns this game positive.
