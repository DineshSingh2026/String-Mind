## Advanced: exact odds and risk

### Formulas
With edge e, commission c, target t:
- P(win) = (1 - e) / t
- return of stake = (1 - e) x (1 - c), less cent rounding: 81% at e = 10%, c = 10%
- standard deviation in net stakes = t x sqrt(p x (1 - p))
- P(crash point = 1.00x) = 1 - (1 - e) / 1.01 = 10.89% at e = 10%

The expected value is negative. No strategy, betting system, timing, seed choice or pattern can change that.

### Defaults, 1000 cent stake, 10% commission
Exact chance that total payouts are below total stakes after n equal rounds:

| target | P(win) | payout on win | n = 10 | n = 50 | n = 100 |
|---|---|---|---|---|---|
| 1.12 | 80.36% | 1008 | 88.8% | over 99.9% | over 99.9% |
| 1.5 | 60.00% | 1350 | 83.3% | 98.7% | 99.9% |
| 2 | 45.00% | 1800 | 73.8% | 92.2% | 98.2% |
| 3 | 30.00% | 2700 | 65.0% | 85.9% | 94.7% |
| 5 | 18.00% | 4500 | 73.7% | 82.3% | 87.8% |
| 10 | 9.00% | 9000 | 77.5% | 70.7% | 81.2% |
| 100 | 0.90% | 90000 | 91.4% | 63.6% | 77.3% |
| 1000 | 0.09% | 900000 | 99.1% | 95.6% | 91.4% |

The values move in steps because only a whole number of wins can cover the stakes.

### Dry spells
P(no win in n rounds) = (1 - p)^n. For 10 rounds: 0.25% at target 2, 13.7% at 5, 38.9% at 10, 91.4% at 100. At target 10, 50 rounds without a win has probability 0.90%.

### Exact target entry
The server computes `floor(cashoutAt x 100) / 100` in floating point. Many 2-decimal values (for example 1.13, 1.15, 2.01, 4.02, 8.2) come out one cent lower. Sending target + 0.001 produces the intended target for every cent value from 1.01 to 1000. A target one cent lower does not change the return formula, but you should know what you are playing.

### Budgeting
For n rounds of s cents: worst case n x s, expected loss `n x (s - (1 - e) x net)`, which is 190 x n cents at s = 1000. Weigh this before agreeing to a session.

### Progressions
Raising the stake after losses leaves each bet at 81% return. A sum of losing-expectation bets has a losing expectation, and with 55% of rounds losing at target 2 a long losing run eventually reaches your budget or the stake limit.

### Settings changes
The edge can be set from 0 to 20 percent. Recompute `P = (1 - edge) / t` and the per-round loss from the live values before each session.
