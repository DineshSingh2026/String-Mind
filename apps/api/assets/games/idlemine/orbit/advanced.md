## Advanced: all fifteen stops, variance and stopping math
### Full default ladder
Next-launch chance is for that launch from the stop below. SD is the standard deviation of the payout in net-stake units when cashing out exactly there: 0.93 x sqrt(1/p - 1).

| Stop | Multiplier | Reach | Next-launch chance | SD |
|---|---|---|---|---|
| inner 1 | 1.06x | 87.74% | 87.74% | 0.35 |
| inner 2 | 1.22x | 76.23% | 86.89% | 0.52 |
| inner 3 | 1.46x | 63.70% | 83.56% | 0.70 |
| inner 4 | 1.78x | 52.25% | 82.02% | 0.89 |
| middle 1 | 2.23x | 41.70% | 79.82% | 1.10 |
| middle 2 | 2.86x | 32.52% | 77.97% | 1.34 |
| middle 3 | 3.76x | 24.73% | 76.06% | 1.62 |
| middle 4 | 5.08x | 18.31% | 74.02% | 1.96 |
| middle 5 | 7.05x | 13.19% | 72.06% | 2.39 |
| outer 1 | 10.08x | 9.23% | 69.94% | 2.92 |
| outer 2 | 14.83x | 6.27% | 67.97% | 3.60 |
| outer 3 | 22.47x | 4.14% | 66.00% | 4.48 |
| outer 4 | 35.11x | 2.65% | 64.00% | 5.64 |
| outer 5 | 56.63x | 1.64% | 62.00% | 7.20 |
| outer 6 | 94.4x | 0.99% | 59.99% | 9.32 |

### No policy beats another
At multiplier m, launching reaches m' with probability m / m', so it is worth m, the same as cashing out. Fixed targets, random targets and rules that react to earlier rounds all average 93% of the net stake. Only the cap breaks the tie, and it makes launching worse.

### The one stop to avoid
When 1 / (1 - commission) is above a stop's multiplier, cashing there has no winning outcome: the result is a loss either way. It keeps the same average but there is no reason to want a plan whose best case is losing.

### Sessions
P(no success in n rounds) = (1 - p)^n. At outer 1 (p = 9.23%), 20 rounds all fail about 14% of the time. At outer 6 (p = 0.99%), 100 rounds all fail about 37% of the time. Expected loss per round is unchanged.

### The idle payout and rounding
A timeout before the first safe launch pays 0.93x of the net stake with no variance: the same average as any climb. Not starting a match costs nothing and is better. Payouts are floored to whole cents, so very small stakes lose a further fraction.
