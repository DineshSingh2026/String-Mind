## Advanced: exact probabilities and value

### Chance of k matches with n picks (10 drawn from 40)
| n | 0 | 1 | 2 | 3 | 4 | 5 or more |
|---|---|---|---|---|---|---|
| 1 | 75% | 25% | | | | |
| 2 | 55.77% | 38.46% | 5.769% | | | |
| 3 | 41.09% | 44.03% | 13.66% | 1.215% | | |
| 4 | 29.99% | 44.42% | 21.42% | 3.939% | 0.230% | |
| 5 | 21.66% | 41.65% | 27.77% | 7.933% | 0.957% | 0.038% |
| 6 | 15.47% | 37.13% | 32.13% | 12.69% | 2.38% | 0.202% |
| 7 | 10.92% | 31.85% | 34.40% | 17.64% | 4.57% | 0.622% |
| 8 | 7.61% | 26.47% | 34.74% | 22.24% | 7.48% | 1.45% |
| 9 | 5.23% | 21.40% | 33.50% | 26.06% | 10.94% | 2.86% |
| 10 | 3.54% | 16.88% | 31.07% | 28.82% | 14.71% | 4.98% |

### Value after commission
Return of stake = `sum over k of P(k) x table[k]` x `(1 - c)`, less cent rounding. At c = 10% the default tables give between 86.4% (5 picks) and 89.1% (10 picks). The expected value is negative. No number choice, betting system, timing or seed can change that.

### Spread and risk (1000 cent stake, 10% commission)
Standard deviation is in net stakes. The last columns give the exact chance that payouts are below stakes after n equal rounds.

| picks | std dev | 1 round | 10 rounds | 50 rounds | 100 rounds |
|---|---|---|---|---|---|
| 1 | 1.68 | 75.0% | 52.6% | 74.8% | 79.2% |
| 2 | 3.92 | 94.2% | 55.2% | 67.4% | 64.4% |
| 3 | 8.76 | 98.8% | 88.5% | 54.3% | 65.7% |
| 4 | 12.11 | 95.8% | 92.2% | 87.9% | 79.4% |
| 5 | 9.88 | 91.1% | 86.8% | 67.6% | 73.6% |
| 6 | 16.01 | 97.4% | 95.8% | 90.3% | 81.7% |
| 7 | 15.67 | 94.8% | 86.9% | 73.0% | 79.8% |
| 8 | 8.97 | 91.1% | 71.4% | 78.0% | 80.4% |
| 9 | 5.95 | 86.2% | 67.8% | 72.7% | 71.6% |
| 10 | 1.44 | 51.5% | 66.4% | 77.4% | 83.6% |

10 picks has both the best return and the smallest spread. 6, 7 and 4 picks swing most.

### Session planning
Expected loss per 1000 cent round: 10 picks about 109 cents, 9 picks about 121, 5 picks about 136. Worst case for n rounds is n x stake. Fewer rounds and smaller stakes lower the expected loss.

### Largest net stake by pick count (default limit 1,000,000 cents)
1: 257,731; 2: 59,523; 3: 12,500; 4: 4,000; 5: 2,222; 6: 1,428; 7-10: 1,000. The global max win per round and the stake range may be lower.

### Recomputing for new tables
Multiply each row entry by its probability (for k of 5 and higher use the hypergeometric formula for each k separately) and sum. If `drawCount` changes, all probabilities change: use `C(n, k) x C(40 - n, D - k) / C(40, D)`.
