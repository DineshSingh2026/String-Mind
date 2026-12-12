## Advanced: exact chances and returns

The chance that the match is card number k (1 to 49) is

P(k) = 3 / (52 - k) x product over j = 1 to k-1 of (49 - j) / (52 - j)

(the product is 1 for k = 1). The values below sum this formula exactly.

### Full table, default odds
| bet | Chance | Odds | Return of net stake | At 10% commission |
|---|---|---|---|---|
| `bahar` | 51.5006% | 1.9 | 97.85% | 88.07% |
| `firstBahar` | 5.8824% | 16.5 | 97.06% | 87.35% |
| `andar` | 48.4994% | 2 | 97.00% | 87.30% |
| `firstAndar` | 5.6471% | 17 | 96.00% | 86.40% |
| `n36` | 1.8968% | 50 | 94.84% | 85.35% |
| `n31` | 3.6975% | 25 | 92.44% | 83.19% |
| `n26` | 6.0984% | 15 | 91.48% | 82.33% |
| `n21` | 9.0996% | 10 | 91.00% | 81.90% |
| `n6` | 21.7047% | 4 | 86.82% | 78.14% |
| `n11` | 16.9028% | 5 | 84.51% | 76.06% |
| `n41` | 0.6963% | 120 | 83.55% | 75.20% |
| `n1` | 27.1068% | 3 | 81.32% | 73.19% |
| `n46` | 0.0960% | 800 | 76.83% | 69.15% |
| `n16` | 12.7011% | 6 | 76.21% | 68.59% |

All are below 100%, so every option has negative expected value. The 10% column is an example: multiply the net return by (1 - c).

### Recomputing after an odds change
Return = chance x odds. The chances never change with the settings; only the odds do. Read `betOptions` before a session and re-rank. An option would need odds above 1 / (chance x (1 - c)) to return more than it takes; check that figure against any new odds instead of assuming.

### Break-even odds at no commission
| bet | Fair odds | bet | Fair odds |
|---|---|---|---|
| `bahar` | 1.942 | `n16` | 7.873 |
| `andar` | 2.062 | `n21` | 10.99 |
| `firstBahar` | 17.00 | `n26` | 16.40 |
| `firstAndar` | 17.71 | `n31` | 27.05 |
| `n1` | 3.689 | `n36` | 52.72 |
| `n6` | 4.607 | `n41` | 143.6 |
| `n11` | 5.916 | `n46` | 1041 |

### Length of a deal
The match comes on average at the 13th card. It is within the first 10 cards in 48.8% of deals, and beyond card 25 in about 12.5%.

### Rounding at small chips
Each option's payout is floored separately, and the split of the net stake is floored too, with leftover cents given out in the fixed option order `andar`, `bahar`, `firstAndar`, `firstBahar`, `n1`, ... `n46`. With odds such as 1.9 or 16.5 this can cost up to a cent per option per deal.

### Variance
For a single chip, the standard deviation per net stake is about 0.95 on `bahar`, 3.9 on `firstBahar` and about 25 on `n46`. A higher figure means a larger chance of finishing a short session ahead and also of losing it all; the average loss follows the return column either way.
