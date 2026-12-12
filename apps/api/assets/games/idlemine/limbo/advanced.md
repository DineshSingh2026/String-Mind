## Advanced: exact odds and risk

### Formulas
With edge e, commission c and target t:
- P(win) = (1 - e) / t
- return of stake = (1 - e) x (1 - c), less cent rounding: 89.1% at e = 1%, c = 10%
- standard deviation in net stakes = t x sqrt(p x (1 - p))

The expected value is negative. No strategy, betting system, timing, seed choice or pattern can change that.

### Defaults, 1000 cent stake, 10% commission
Exact chance that total payouts are below total stakes after n equal rounds:

| target | P(win) | payout on win | n = 10 | n = 50 | n = 100 |
|---|---|---|---|---|---|
| 1.12 | 88.39% | 1008 | 70.9% | 99.8% | over 99.9% |
| 1.5 | 66.00% | 1350 | 71.6% | 91.3% | 96.6% |
| 2 | 49.50% | 1800 | 63.5% | 78.2% | 88.5% |
| 3 | 33.00% | 2700 | 56.8% | 73.0% | 83.1% |
| 5 | 19.80% | 4500 | 68.4% | 72.3% | 75.5% |
| 10 | 9.90% | 9000 | 74.0% | 62.5% | 71.5% |
| 50 | 1.98% | 45000 | 81.9% | 73.9% | 68.2% |
| 100 | 0.99% | 90000 | 90.5% | 60.8% | 73.9% |

The figures do not move smoothly because the number of wins needed to break even changes in steps.

### Dry spells
P(no win in n rounds) = (1 - p)^n.

| target | no win in 10 | no win in 50 |
|---|---|---|
| 2 | 0.11% | negligible |
| 5 | 11.0% | 0.0016% |
| 10 | 35.3% | 0.54% |
| 50 | 81.9% | 36.8% |
| 100 | 90.5% | 60.8% |

### One high target or many low rounds
Every cent of turnover pays the commission and the edge, so total turnover, not the target, drives the expected loss. Reaching for a multiple of your stake by winning and re-staking several low-target rounds pays commission and edge again each time. A single round at the wanted multiple (after allowing for the commission) is the cheapest form of the attempt.

### Why progressions fail
Doubling after losses needs a stake of `2^L` times the first after L losses. Stake limits, the max win check and your budget end the sequence, and each bet still returns only 89.1% on average, so the total expectation is the sum of negative expectations.

### When settings change
Recompute: chance `(1 - houseEdgePercent/100) / t`, win `floor(net x t)`. For n rounds of s cents the worst case is n x s and the expected loss is `n x (s - (1 - e) x net)`.
