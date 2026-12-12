## Advanced: exact distribution

### Computing the return
Return of net with b bars = `b x sum(weight x value_b) / 1000`, where value_b is the base value x 5 / b floored to the cent. Return of stake = that times `(1 - c)`, less cent rounding of the payout: 87.03% for 1, 2 and 5 bars at c = 10%, 86.66% for 3, 86.89% for 4. The expected value is negative. No tile choice, betting system, timing or seed can change that.

### Per round figures (exact)
| bars | standard deviation (net stakes) | below 1x net | exactly 1x | above 1x | lowest | chance of 9x |
|---|---|---|---|---|---|---|
| 1 | 1.312 | 71.5% | 0% | 28.5% | 0.40x | 2% |
| 2 | 0.928 | 76.4% | 0% | 23.6% | 0.40x | 0.04% |
| 3 | 0.759 | 70.9% | 1.5% | 27.6% | 0.39x | 0.0008% |
| 4 | 0.656 | 70.0% | 0.4% | 29.6% | 0.40x | 0.000016% |
| 5 | 0.587 | 68.3% | 3.0% | 28.8% | 0.40x | about 0.0000003% |

"Above 1x" is larger than the chance of gaining after commission, because multipliers between 1 and 1.11 still do not make money at 10%.

### Chance of being behind
Exact probability that payouts total less than stakes after n equal 1000 cent rounds at a 10% commission:

| bars | n = 10 | n = 50 | n = 100 |
|---|---|---|---|
| 1 | 75.3% | 79.3% | 86.2% |
| 2 | 71.9% | 86.2% | 93.2% |
| 3 | 76.0% | 90.9% | 96.8% |
| 4 | 77.7% | 93.4% | 98.2% |
| 5 | 79.3% | 95.1% | 98.9% |

Spreading over more bars averages the draw and pulls results toward the negative mean, so long sessions with 5 bars almost always end behind, by a fairly predictable amount.

### Session budgets
Expected loss for n rounds of s cents = `n x (s - R x net)` with R the return of net: for s = 1000 about 130 x n cents (1, 2, 5 bars). No round pays less than 0.39x net, so at a 10% commission a 1000 cent round returns at least 351 cents. The worst case for n such rounds is therefore about 650 x n cents rather than the whole 1000 x n.

### Max win
The top total is 9x for every bar count at defaults, so net stake x 9 must not exceed 500,000 cents or the global max win. Stake changes do not alter any probability above, only the cent amounts.

### Verification
`picked[i]` equals `board[tiles[i]]`, `multiplier` is their sum, and the payout is `floor(net x multiplier)`.
