## Advanced: where the return comes from

Exact figures from all 759,375 stop combinations of the default strips, with the free spins convolved from the same distribution.

### Return by source (multiple of net stake)
| source | return |
|---|---|
| paid spin lines | 63.23% |
| scatter pays | 14.08% |
| free spin lines | 11.43% |
| total | 88.74% |

### Scatter frequency on the paid spin
Each reel shows its SCATTER with chance 3/15 = 1/5, independently, so the count is binomial(5, 0.2):

| scatters | chance | pay | free spins |
|---|---|---|---|
| 0 | 32.768% | - | - |
| 1 | 40.96% | - | - |
| 2 | 20.48% | - | - |
| 3 | 5.12% | 2x | 3 |
| 4 | 0.64% | 5x | 4 |
| 5 | 0.032% | 20x | 5 |

Free spins therefore arrive about once in 17 rounds (5.79%), an average of 0.181 free spins per paid round. Each is worth 0.632x the net stake on average.

### Per-line probabilities (one payline, percent)
| symbol | exactly 3 | exactly 4 | 5 | return |
|---|---|---|---|---|
| RUBY | 1.7165 | 0.4621 | 0.1684 | 15.70% |
| EMERALD | 1.3689 | 0.3694 | 0.1347 | 12.54% |
| SAPPHIRE | 1.0212 | 0.2767 | 0.1010 | 13.30% |
| TOPAZ | 1.3689 | 0.3694 | 0.1347 | 17.77% |
| DIAMOND | 0.1798 | 0.0257 | 0.0042 | 3.92% |

The five return values add to 63.23%: with 10 lines each paying value/10, line return = sum of value x per-line probability.

### Recompute after a change
L = sum over symbols and counts of (table value x per-line probability above), with values from the endpoint's `paytable`.
Scatter part = 0.0512 s3 + 0.0064 s4 + 0.00032 s5.
Free part = (0.0512 f3 + 0.0064 f4 + 0.00032 f5) x L.
Return of net stake = L + scatter part + free part (an upper bound if the cap starts to bind). Return of stake = that x (1 - commission). The endpoint's values are already multiplied by the pay scale.

### The cap and the tail
A round of 50x or more has a chance of about 2 in 100 million at default pays, so the 100x cap is practically never reached. Do not plan around a large hit.

### Conclusion
At 10% commission the stake returns 79.87%; expected value is negative. No betting system, seed or timing alters stop probabilities. The only lever on expected loss is the total amount staked: stake x spins.
