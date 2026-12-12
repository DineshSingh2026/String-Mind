## Advanced: every spread priced exactly

Third card drawn from the 50 unseen cards: chance = 4g / 50 for spread g. Return = chance x multiplier.

### Default table
| Spread | Chance | Multiplier | Return of net bet | Return of bet at 10% commission |
|---|---|---|---|---|
| 1 | 8% | 11.87 | 94.96% | 85.46% |
| 2 | 16% | 5.93 | 94.88% | 85.39% |
| 3 | 24% | 3.95 | 94.80% | 85.32% |
| 4 | 32% | 2.96 | 94.72% | 85.25% |
| 5 | 40% | 2.37 | 94.80% | 85.32% |
| 6 | 48% | 1.97 | 94.56% | 85.10% |
| 7 | 56% | 1.69 | 94.64% | 85.18% |
| 8 | 64% | 1.48 | 94.72% | 85.25% |
| 9 | 72% | 1.31 | 94.32% | 84.89% |
| 10 | 80% | 1.18 | 94.40% | 84.96% |
| 11 | 88% | 1.07 | 94.16% | not offered |

The 10% column is an example; multiply the net return by (1 - c). Spread 11 pays 1.07 x 0.90 = 0.963 of the bet at 10%, so it is redealt there.

### Conclusion
Every offered bet has negative expected value at every commission, including zero. Optimal strategy is `skip` on all deals. This is a calculation, not caution: no combination of bet sizes over negative bets adds up to a positive result, and being free to skip does not create an edge because each deal is judged on its own known odds.

### Ranking when bets are required
By lowest expected loss per bet: spread 1, then 2, then 3 and 5 (equal), then 4 and 8 (equal). Spread 9 costs the most among spreads 1-10. The whole difference between best and worst of those is under 0.7% of the bet, much less than the effect of the amount you choose or the number of bets.

### How often each spread appears
Share of all two-card deals before any redeal:

| Spread | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Share | 20.36% | 13.27% | 12.07% | 10.86% | 9.65% | 8.45% |

| Spread | 6 | 7 | 8 | 9 | 10 | 11 |
|---|---|---|---|---|---|---|
| Share | 7.24% | 6.03% | 4.83% | 3.62% | 2.41% | 1.21% |

Spread 0 is never offered.

### Rounding
Both the commission and the win are rounded against the player. At a 1000-cent bet with 10% commission the net is 900, and a spread-1 win pays floor(900 x 11.87) = 10683. Amounts whose commission is not a whole number of cents lose up to one extra cent; the narrow-spread multiplier then magnifies it, so prefer round amounts.

### Variance, if you bet
Standard deviation per net stake is about 3.2 at spread 1, about 1.2 at spread 5 and about 0.47 at spread 10. After n bets the expected loss grows with n while the luck component grows only with the square root of n, so the longer you play, the more certain the loss becomes.

### Bet cap
`betRange.maxCents` shrinks for high multipliers because it keeps the win under the max win per round. Re-read it on every deal instead of reusing the previous amount.
