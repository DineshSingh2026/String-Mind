## Advanced: exact returns, volatility and session odds

### Per spin, single bet (default odds, 10% commission)
Every bet returns 87.57% of the stake: an expected loss of 12.43%.

| bet | standard deviation, in stakes |
|---|---|
| even-money | 0.90 |
| dozen / column | 1.26 |
| line | 1.99 |
| corner | 2.52 |
| street | 2.95 |
| split | 3.66 |
| straight | 5.25 |

### Chance of being ahead after N spins (exact, same bet, flat stake)
| bet | 10 | 50 | 100 | cannot cover a stake within 100 spins, starting with 20 |
|---|---|---|---|---|
| even-money | 34.4% | 18.5% | 8.5% | 28.9% |
| dozen / column | 41.6% | 24.2% | 14.0% | 40.4% |
| line | 50.0% | 28.6% | 26.2% | 54.0% |
| corner | 29.5% | 29.4% | 28.3% | 60.3% |
| street | 57.1% | 38.2% | 29.2% | 65.5% |
| split | 42.6% | 28.5% | 29.7% | 68.5% |
| straight | 24.0% | 39.3% | 28.6% | 77.6% |

Values jump between columns because being ahead needs a whole number of wins.

### How to use it
- To last a set number of spins, take even-money bets.
- Higher volatility generally buys a larger chance of a good finish and a larger chance of running out, at the same average cost.
- The cheapest session is the one with the least money staked in total.

### Evaluate any slip
```
net = stake - ceil(stake * pct / 100)
split net over the bets in proportion to amountCents (floor, spare cents in order)
pay(pocket) = sum floor(part * (odds+1)) over winning bets, for all 37 pockets
EV = mean(pay) - stake
P(profit) = count(pay > stake) / 37
```
With default odds the mean of pay is 36/37 of net, apart from the rounding of the split, whatever the slip.

### Admin-changed odds
Odds can differ per type (even-money bets share one value), within 0 to 1000 to 1. Recompute the return for each type before reusing an old slip, and re-quote after `TERMS_CHANGED`. If any type were ever above 100% of the stake, report that unusual configuration to your owner.

### Betting systems
Doubling, Fibonacci, wheel sectors and hot or cold numbers change only the stake sequence. They cannot change 36/37 or the commission.
