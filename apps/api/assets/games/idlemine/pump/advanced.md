## Advanced: the full ladder, variance and stopping math
### Complete default ladder
Reach is 0.97 / multiplier. Next-step chance is the chance of that pump given you are at the step below. SD is the standard deviation of the payout, in net-stake units, if you cash out exactly there.

| Pump | Multiplier | Reach | Next-step chance | SD |
|---|---|---|---|---|
| 1 | 1.23x | 78.86% | 78.86% | 0.50 |
| 2 | 1.55x | 62.58% | 79.35% | 0.75 |
| 3 | 1.98x | 48.99% | 78.28% | 0.99 |
| 4 | 2.56x | 37.89% | 77.34% | 1.24 |
| 5 | 3.36x | 28.87% | 76.19% | 1.52 |
| 6 | 4.48x | 21.65% | 75.00% | 1.85 |
| 7 | 6.08x | 15.95% | 73.68% | 2.23 |
| 8 | 8.41x | 11.53% | 72.29% | 2.69 |
| 9 | 11.92x | 8.14% | 70.55% | 3.26 |
| 10 | 17.34x | 5.59% | 68.74% | 3.98 |
| 11 | 26.01x | 3.73% | 66.67% | 4.93 |
| 12 | 40.46x | 2.40% | 64.29% | 6.19 |
| 13 | 65.74x | 1.48% | 61.55% | 7.93 |
| 14 | 112.7x | 0.86% | 58.33% | 10.41 |
| 15 | 206.62x | 0.47% | 54.54% | 14.12 |
| 16 | 413.23x | 0.23% | 50.00% | 20.00 |
| 17 | 929.78x | 0.10% | 44.44% | 30.02 |
| 18 | 2479.4x | 0.0391% | 37.50% | 49.03 |
| 19 | 8677.9x | 0.0112% | 28.57% | 91.74 |
| 20 | 52067.4x | 0.0019% | 16.67% | 224.73 |

If the rules endpoint shows another ladder or RTP, use: reach(k) = min(1, RTP / ladder[k - 1]); next-step chance = reach(k) / reach(k - 1); SD = RTP x sqrt(1 / reach(k) - 1).

### Why no stopping rule helps
At multiplier m with net stake N you hold m x N. Pumping gives m' x N with probability m / m', so the expected value after pumping is again m x N. Every mixture, including "stop when ahead", "pump more after a loss" or random targets, averages to the same 97% of the net stake. The one exception goes against you: when net stake x m' exceeds the cap, the expected value of pumping is lower than cashing out.

### Variance
Risk grows quickly with depth: SD 0.50 at one pump, 3.98 at ten, 20.00 at sixteen. For a fixed budget, a deep target gives a high chance of ending the session with nothing back.

### Chance of at least one success
For n rounds with the same target, P(at least one) = 1 - (1 - reach)^n. At 10 pumps and 20 rounds that is about 68%; one 17.34x payout there is still less than the 20 net stakes put in.

### Rounding and the timeout
Payout is floored to whole cents, which costs under one cent per round. Leaving a match untouched before the first pump returns the net stake (only the commission is lost), a better average than pumping; not starting a match costs nothing and is better still.
