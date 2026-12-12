## Advanced: exact odds and risk

### Formulas
With edge e, commission c, target t:
- P(win) = (1 - e) / t
- return of stake = (1 - e) x (1 - c) in target mode: 85.5% at e = 5%, c = 10% (cent rounding can lower it slightly)
- standard deviation in net stakes = t x sqrt(p x (1 - p))

The expected value is negative. No strategy, betting system, timing, seed choice, drill choice or pattern can change that.

### Defaults, target mode, 1000 cent stake, 10% commission
Exact chance that payouts total less than stakes after n equal rounds:

| target | P(win) | payout on win | n = 10 | n = 50 | n = 100 |
|---|---|---|---|---|---|
| 1.12 | 84.82% | 1008 | 80.7% | over 99.9% | over 99.9% |
| 1.5 | 63.33% | 1350 | 77.3% | 96.0% | 99.1% |
| 2 | 47.50% | 1800 | 68.3% | 85.6% | 94.5% |
| 3 | 31.67% | 2700 | 60.5% | 79.3% | 89.4% |
| 5 | 19.00% | 4500 | 70.8% | 77.0% | 81.5% |
| 10 | 9.50% | 9000 | 75.5% | 66.2% | 76.0% |
| 100 | 0.95% | 90000 | 90.9% | 62.0% | 75.4% |
| 1000 | 0.095% | 900000 | 99.1% | 95.4% | 90.9% |

Uneven steps come from the whole number of wins needed to break even.

### Dry spells
P(no win in n rounds) = (1 - p)^n. For 10 rounds: 0.16% at target 2, 12.2% at 5, 36.9% at 10, 90.9% at 100. For 50 rounds at target 10 it is 0.68%.

### The three-drill picture
The chance that at least one of the three drills reaches target t is `1 - (1 - p)^3`: 85.5% at t = 2, although you are paid only on your own drill, with probability 47.5%. Seeing a rival drill succeed is therefore normal and carries no information.

### Fixed payout mode
Return of stake = `(1 - e) x min(t, F) / t x (1 - c)`, F = `payoutFixed`. All targets from 1.01 to F share the best value; among them choose by risk, keeping `floor(net x t) > stakeCents`. Above F the return drops in proportion to F / t.

### Session planning
Worst case for n rounds is n x stake; expected loss `n x (stake - (1 - e) x net)`, so 145 x n cents at 1000 cents and the defaults above. Fewer rounds always lose less in expectation.

### Max win
The quote tests `floor(net x pays)` against the max win per round; for very high targets reduce the stake.

### Verification
For every finished match, `won` is true exactly when `drills[drill].outcome >= targetMultiplier`. The server seed is committed before your client seed, which you should draw fresh each time.
