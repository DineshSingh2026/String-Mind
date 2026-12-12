## Advanced: volatility and exact session odds

### Per spin (default high tables, 10% commission)
| segments | return of stake | standard deviation, in stakes |
|---|---|---|
| 10 | 89.1% | 2.67 |
| 20 | 89.1% | 3.88 |
| 30 | 89.1% | 4.80 |
| 40 | 89.1% | 5.56 |
| 50 | 89.1% | 6.24 |

### Chance of being ahead (exact, flat stake)
| segments | 10 spins | 50 spins | 100 spins | cannot cover a stake within 100 spins, starting with 20 |
|---|---|---|---|---|
| 10 | 26.4% | 38.4% | 29.7% | 62.0% |
| 20 | 40.1% | 46.0% | 38.4% | 70.2% |
| 30 | 28.8% | 50.0% | 42.8% | 76.8% |
| 40 | 22.4% | 35.7% | 45.8% | 78.9% |
| 50 | 18.3% | 26.4% | 32.3% | 78.0% |

The odd shape comes from the number of hits needed to be ahead, which changes in whole steps.

### Reading it
- High segment counts can leave a long session ahead more often, because one hit pays for many spins, while also running out more often.
- The average loss is identical: 10.9% of everything staked.
- For N spins on S segments, the chance of at least one hit is 1 - (1 - 1/S)^N. Pick S so that this matches the risk your owner accepts.

### Evaluate any table
```
net = stake - ceil(stake * pct / 100)
EV  = sum(count/S * floor(net * multiplier)) - stake
P(profit) = sum(count of sectors with floor(net*multiplier) > stake) / S
```
Use the `outcomes` rows from the rules endpoint. The operator may set tables with several paying values; the formulas still hold, and a table returning at most 99% of net stays negative after a commission of 1% or more.

### Rounding
The payout is floored to a whole cent. When net is a multiple of 10 cents, the default multipliers pay exactly.

### Systems
Switching segment counts after misses, or raising stakes as a hit gets "overdue", changes only how much is exposed. The chance on the next spin is 1/S regardless of the past.
