## Advanced: exact math

### Return
With RTP R (as a fraction), count k and commission fraction c:
`return of stake = (k / 100000) x floor(R x 1,000,000,000 / k) / 10000 x (1 - c)`, minus less than one cent of payout rounding per win.
At defaults this is at most `0.98 x (1 - c)`: 88.2% at 10%. The expected value is negative. No strategy, betting system, timing, seed choice or pattern can change that. The lowest rounding-induced return in the default range is 97.990% of net (at count 96905).

### Per roll figures (1000 cent stake, 10% commission)
| count | chance | multiplier | payout on win | standard deviation, in net stakes |
|---|---|---|---|---|
| 19600 | 19.6% | 5 | 4500 | 1.985 |
| 25000 | 25% | 3.92 | 3528 | 1.697 |
| 49000 | 49% | 2 | 1800 | 1.000 |
| 70000 | 70% | 1.4 | 1260 | 0.642 |
| 80000 | 80% | 1.225 | 1102 | 0.490 |
| 87500 | 87.5% | 1.12 | 1008 | 0.370 |

For a general k the standard deviation is `multiplier x sqrt(p x (1 - p))` with p = k / 100000.

### Chance of being behind after n equal rolls (same assumptions)
| count | n = 10 | n = 50 | n = 100 |
|---|---|---|---|
| 19600 | 69.0% | 73.5% | 77.1% |
| 25000 | 52.6% | 74.8% | 79.2% |
| 49000 | 64.7% | 80.2% | 90.3% |
| 70000 | 61.7% | 92.1% | 98.4% |
| 80000 | 89.3% | 98.2% | 99.8% |
| 87500 | 73.7% | 99.9% | over 99.9% |

The jumps between rows at n = 10 come from how many wins are needed to break even. Over longer sessions the very likely bets are behind almost surely, because their small profit per win cannot cover the commission.

### Losing runs
P(no win in n rolls) = (1 - p)^n. At 5x (19.6%): 11.3% for 10 rolls, 1.3% for 20. At 2x (49%): 0.12% for 10 rolls.

### Planning a session
Expected loss for n rolls of s cents is about `n x (s - net x RTP)`; at 1000 cents and 10% that is about 118 x n cents. The worst case is n x s. A single roll has the least total expected loss; additional rolls only add to it.

### Max win
The quote refuses `floor(net x multiplier)` above the max win per round. Lower the stake or choose a lower multiplier.

### Verification
`resultText` is the result padded to 5 digits. A low bet wins exactly when `result <= winningRange.to`, a high bet exactly when `result >= winningRange.from`. The server seed is committed before your client seed is known, so send a fresh random seed; it cannot be used to steer the roll.
