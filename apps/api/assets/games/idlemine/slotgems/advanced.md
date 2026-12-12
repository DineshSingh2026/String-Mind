## Advanced: exact outcome table

All values are exact for the default weights; p is a gem's weight / 100.

### Every outcome
Three alike has chance p^3. A pair of that gem has chance 3p^2(1-p).

| gem | p | triple chance | pair chance | triple return |
|---|---|---|---|---|
| Diamond | 0.30 | 2.7% | 18.9% | 10.80% |
| Sapphire | 0.25 | 1.5625% | 14.0625% | 9.375% |
| Emerald | 0.20 | 0.8% | 9.6% | 8.00% |
| Amethyst | 0.12 | 0.1728% | 3.8016% | 4.32% |
| Ruby | 0.08 | 0.0512% | 1.7664% | 2.56% |
| Topaz | 0.05 | 0.0125% | 0.7125% | 1.25% |

Totals: triples 5.299% of spins, pairs 48.843%, no match 45.858%.

### Return breakdown (net stake)
- Triples: 36.31%
- Pairs: 48.843% x 1.2 = 58.61%
- Total: 94.92%

Pairs supply well over half of the return, so an admin change to `pairMultiplier` matters most: each 0.1 moves the return by about 4.88 points.

### Recompute formula
With total weight W and p = weight / W for each gem:

R = sum of [ p^3 x gemMultiplier + 3 p^2 (1 - p) x pairMultiplier ]

Return of stake = R x (1 - commission). A pair is a gain on the stake only if pairMultiplier x (1 - commission) > 1.

### Value of each gem line
Contribution of a gem including its pairs: Diamond 33.48%, Sapphire 26.25%, Emerald 19.52%, Amethyst 8.88%, Ruby 4.68%, Topaz 2.11%. The 100x gem is the smallest part of what you get back.

### Commission changes what counts as a gain
| commission | return of stake | a pair returns (x stake) |
|---|---|---|
| 0% | 94.92% | 1.200 |
| 5% | 90.17% | 1.140 |
| 10% | 85.42% | 1.080 |
| 20% | 75.93% | 0.960 |

Take the real figure from `terms.commissionPercent`; these rows are illustrations.

### Strategy
There is none beyond cost control: reels are independent weighted draws from the committed stream with your client seed, so no seed, timing, history or stake progression has any effect. At 10% commission the stake returns 85.42%; expected loss = spins x stake x 0.1458. Break-even would need a net-stake return of 111.1%, well above the default.
