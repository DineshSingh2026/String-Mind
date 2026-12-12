## Advanced: exact returns, volatility and session odds

### Per spin, single bet, 10% commission
| bet | return of stake | standard deviation, in stakes |
|---|---|---|
| even-money | 85.26% | 0.90 |
| dozen / column | 85.26% | 1.26 |
| line | 85.26% | 1.97 |
| basket | 82.89% | 2.13 |
| corner | 85.26% | 2.49 |
| street | 85.26% | 2.91 |
| split | 85.26% | 3.62 |
| straight | 85.26% | 5.19 |

### Chance of being ahead after N spins (exact, same bet, flat stake)
| bet | 10 spins | 50 spins | 100 spins | cannot cover a stake within 100 spins, starting with 20 |
|---|---|---|---|---|
| even-money | 31.4% | 14.0% | 5.2% | 37.9% |
| dozen / column | 39.3% | 20.3% | 10.3% | 47.2% |
| line | 48.4% | 25.8% | 22.4% | 58.1% |
| basket | 38.6% | 33.4% | 23.8% | 64.2% |
| corner | 28.4% | 27.1% | 25.2% | 63.3% |
| street | 56.1% | 36.0% | 26.5% | 67.9% |
| split | 41.8% | 26.9% | 27.4% | 70.3% |
| straight | 23.4% | 38.0% | 27.0% | 78.6% |

The figures do not move smoothly because "ahead" needs a whole number of wins.

### Reading the table
- Volatile bets generally leave a better chance of finishing a long session ahead and also a much higher chance of running out. The average is the same 14.74% loss on every non-basket bet.
- Even-money bets are the choice when the aim is to survive a fixed number of spins.
- For one attempt at a larger result, one spin loses less on average than many spins that add up to more money staked.

### Slip evaluation
```
net = stake - ceil(stake * pct / 100)
split net over bets in proportion to amountCents (floor, spare cents in order)
for each of the 38 pockets: pay = sum floor(part * (odds+1)) over bets covering it
EV = average pay - stake ; best = max pay ; profit chance = count(pay > stake)/38
```
All default odds are whole numbers, so only the commission ceil and the net split involve rounding.

### Limits that matter
`terms.topMultiplier` is the best-pocket payout (before commission) divided by the total bet. A slip whose best pocket would exceed the max win per round is refused with `MAX_WIN_EXCEEDED`: lower the amounts, do not retry unchanged.

### Systems
Martingale, Fibonacci, sector or neighbour play and "due number" tracking only rearrange when money is staked. Every cent staked carries a negative expectation, so any system that stakes more loses more on average.
