## Advanced: optimal stopping, all difficulties and variance
### The proof
With k >= 1 cleared rows you hold L(k). One more pick is worth q x L(k + 1), where q = safePerRow / columns. Since L(k) is about (0.95 / q)^k, this equals about 0.95 x L(k), less than L(k). So by backward induction the optimal policy is: pick once, then cash out. This holds on every difficulty.

### Easy, all rows (computed)
SD is the standard deviation of the payout in net-stake units.

| Rows | Multiplier | Reach | Return of net stake | SD |
|---|---|---|---|---|
| 1 | 1.2666x | 75.00% | 94.99% | 0.55 |
| 2 | 1.6044x | 56.25% | 90.25% | 0.80 |
| 3 | 2.0322x | 42.19% | 85.73% | 1.00 |
| 4 | 2.5742x | 31.64% | 81.45% | 1.20 |
| 5 | 3.2607x | 23.73% | 77.38% | 1.39 |
| 6 | 4.1302x | 17.80% | 73.51% | 1.58 |
| 7 | 5.2316x | 13.35% | 69.83% | 1.78 |
| 8 | 6.6267x | 10.01% | 66.34% | 1.99 |
| 9 | 8.3938x | 7.51% | 63.02% | 2.21 |

### Medium and Hard (only if enabled)

| Rows | Medium multiplier | Medium reach | Hard multiplier | Hard reach | Return of net stake |
|---|---|---|---|---|---|
| 1 | 1.9x | 50.00% | 3.8x | 25.00% | 95.00% |
| 2 | 3.61x | 25.00% | 14.44x | 6.25% | 90.25% |
| 3 | 6.859x | 12.50% | 54.872x | 1.56% | 85.74% |
| 4 | 13.0321x | 6.25% | 208.5136x | 0.39% | 81.45% |
| 5 | 24.7609x | 3.13% | 792.3516x | 0.0977% | 77.38% |
| 6 | 47.0458x | 1.56% | 3010.9363x | 0.0244% | 73.51% |
| 7 | 89.3871x | 0.78% | 11441.5582x | 0.0061% | 69.83% |
| 8 | 169.8356x | 0.39% | 43477.9213x | 0.0015% | 66.34% |
| 9 | 322.6876x | 0.20% | 165216.1012x | 0.0004% | 63.02% |

Their first-row return is 95%, a fraction above Easy only because Easy's multiplier is rounded down, but the spread is much larger (SD 0.95 and 1.65 against 0.55). With averages that close, Easy is the steadier line.

### The zero-variance equivalent
A timeout before the first pick pays 0.94995x of the net stake on Easy: the same average as pick-once-and-cash-out, with no variance. On Medium and Hard it pays 0.95x. It is still below your stake.

### Rounding and the cap
Payout is floored to whole cents: with a net stake of 900, row 1 on Easy pays 1139. On very small stakes this lowers the return noticeably, so compute floor(net stake x 1.2666) before choosing a stake. The cap never binds at row 1 with ordinary stakes.

### What follows
Expected loss per match on Easy with the optimal line = stake - 0.94995 x net stake. Total expected loss grows with the number of matches; the only way to make it zero is not to start one.
