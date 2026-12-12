## Advanced: exact probabilities and value

### Chance of h hits with k picks
`C(k, h) x C(40 - k, 10 - h) / C(40, 10)`

| picks | 0 | 1 | 2 | 3 | 4 | 5 or more |
|---|---|---|---|---|---|---|
| 1 | 75% | 25% | | | | |
| 2 | 55.77% | 38.46% | 5.769% | | | |
| 3 | 41.09% | 44.03% | 13.66% | 1.215% | | |
| 4 | 29.99% | 44.42% | 21.42% | 3.939% | 0.230% | |
| 5 | 21.66% | 41.65% | 27.77% | 7.933% | 0.957% | 0.038% |
| 6 | 15.47% | 37.13% | 32.13% | 12.69% | 2.38% | 0.202% |
| 7 | 10.92% | 31.85% | 34.40% | 17.64% | 4.57% | 0.622% |
| 8 | 7.61% | 26.47% | 34.74% | 22.24% | 7.48% | 1.45% |
| 9 | 5.23% | 21.40% | 33.50% | 26.06% | 10.94% | 2.86% |
| 10 | 3.54% | 16.88% | 31.07% | 28.82% | 14.71% | 4.98% |

### Default High rows
Return of net, standard deviation in net stakes, and the exact chance of payouts below stakes after n equal 1000 cent rounds at a 10% commission:

| picks | return | std dev | 10 rounds | 50 rounds | 100 rounds |
|---|---|---|---|---|---|
| 1 | 90.00% | 1.56 | 77.6% | 83.7% | 89.6% |
| 2 | 90.00% | 3.64 | 55.2% | 67.4% | 78.0% |
| 3 | 89.97% | 7.74 | 88.5% | 54.3% | 65.7% |
| 4 | 89.87% | 1.90 | 71.9% | 79.9% | 86.6% |
| 5 | 89.93% | 2.98 | 73.4% | 73.1% | 78.1% |
| 6 | 89.78% | 2.37 | 68.3% | 77.0% | 82.8% |
| 7 | 89.92% | 2.61 | 72.0% | 76.6% | 81.4% |
| 8 | 89.92% | 1.78 | 71.5% | 82.7% | 88.7% |
| 9 | 89.88% | 3.74 | 74.8% | 73.1% | 76.4% |
| 10 | 89.93% | 2.52 | 74.6% | 78.3% | 82.7% |

### Default Low and Medium returns for 1 to 10 picks (only if enabled)
- Low: 97.00, 96.75, 96.73, 96.88, 96.88, 96.72, 96.94, 96.78, 96.77, 96.64 percent.
- Medium: 97.00, 96.65, 96.89, 96.78, 96.67, 96.84, 96.83, 96.86, 96.83, 96.82 percent.

The exact Low and Medium rows are in the rules endpoint when those risks are enabled.

### Value after commission
Return of stake = return of net x (1 - c), less cent rounding: about 81% for High and 87% for Low or Medium at 10%. The expected value is negative in every row. No number choice, risk switching, betting system, timing or seed can change that.

### Session planning
Expected loss per 1000 cent round: High about 190 cents, Low or Medium about 127 to 131. Worst case for n rounds is n x stake.

### Max stake
The net stake times the top multiplier of the chosen row must stay within the max win per round, so rows with large tops (High 9 and 10 picks) need the smallest stakes when that limit is tight.

### Recomputing a changed row
Return of net = sum over h of `P(h) x row[h]`. For hits of 5 and above evaluate each h with the formula rather than the grouped column.
