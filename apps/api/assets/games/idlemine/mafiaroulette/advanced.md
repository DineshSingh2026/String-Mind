## Advanced: every pattern, exact odds and risk
### All possible loads (6 chambers, RTP 95%)
"Groups" are the lengths of the empty runs. The load share is the chance of being dealt that pattern type for your bullet count; the example is one rotation of the type, others (including mirror images) behave the same. Each stop column shows chance and multiplier; a dash means impossible.

| Bullets | Groups | Example `loadPattern` | Load share | 1 shot | 2 shots | 3 shots | 4 shots | 5 shots |
|---|---|---|---|---|---|---|---|---|
| 1 | 5 | [0] | 100% | 83.33% / 1.140x | 66.67% / 1.425x | 50.00% / 1.900x | 33.33% / 2.850x | 16.67% / 5.700x |
| 2 | 4 | [0, 1] | 40% | 66.67% / 1.425x | 50.00% / 1.900x | 33.33% / 2.850x | 16.67% / 5.700x | - |
| 2 | 3 and 1 | [0, 2] | 40% | 66.67% / 1.425x | 33.33% / 2.850x | 16.67% / 5.700x | - | - |
| 2 | 2 and 2 | [0, 3] | 20% | 66.67% / 1.425x | 33.33% / 2.850x | - | - | - |
| 3 | 3 | [0, 1, 2] | 30% | 50.00% / 1.900x | 33.33% / 2.850x | 16.67% / 5.700x | - | - |
| 3 | 2 and 1 | [0, 1, 3] | 60% | 50.00% / 1.900x | 16.67% / 5.700x | - | - | - |
| 3 | 1, 1 and 1 | [0, 2, 4] | 10% | 50.00% / 1.900x | - | - | - | - |
| 4 | 2 | [0, 1, 2, 3] | 40% | 33.33% / 2.850x | 16.67% / 5.700x | - | - | - |
| 4 | 1 and 1 | [0, 1, 2, 4] | 60% | 33.33% / 2.850x | - | - | - | - |
| 5 | 1 | [0, 1, 2, 3, 4] | 100% | 16.67% / 5.700x | - | - | - | - |

For another RTP, multiplier = RTP / chance. For another cylinder size, use the group formula with the live `totalChambers` as the divisor.

### Optimal play
1. Never shoot when `nextSafeChance` is 0. This is the one decision with a certain bad outcome.
2. Every other decision is neutral in expectation: at current multiplier m the next shot pays m' with probability m / m', so shooting is worth exactly m again.
3. Therefore choose the stop by risk. The standard deviation of the payout, in net-stake units, at a stop with chance p is 0.95 x sqrt(1/p - 1):

| p | 83.33% | 66.67% | 50% | 33.33% | 16.67% |
|---|---|---|---|---|---|
| SD | 0.42 | 0.67 | 0.95 | 1.34 | 2.12 |

### Comparing choices before you stake
The pattern is dealt after the stake, so plan with the first shot, which depends only on the bullet count: chance (6 - d) / 6 with d bullets. The largest multiplier anywhere is 5.70x (a one-in-six line); five bullets and one shot always offers it, and no deeper line on any other bullet count pays more.

### Timeout and rounding
Payout is floored to whole cents. If the live policy is `cashout` or `refund`, a round left untouched before the first shot returns the net stake, which beats shooting on average; if it is `forfeit` a timeout pays nothing, so always act. Not starting a match costs nothing and is the best result available on average.
