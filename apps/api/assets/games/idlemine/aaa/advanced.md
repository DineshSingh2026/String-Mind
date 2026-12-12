## Advanced: upgrade distribution and session odds

### Chance of each odds level on a target, with the Extra Bet
| target | base odds | level 1 | level 2 | level 3 | level 4 | average odds |
|---|---|---|---|---|---|---|
| alice | 45% | 27.5% | 16.5% | 8.25% | 2.75% | 3.0075 |
| bob | 20% | 40% | 24% | 12% | 4% | 4.43 |
| charlie | 10% | 45% | 27% | 13.5% | 4.5% | 5.595 |

Return of the net stake = P(card) x average odds / (1 + cost / 100), which gives 92.54%, 90.87% and 86.08%.

### Value of the Extra Bet
It would only match the plain bet if average odds were 1.5 times the base odds: 3.15, 4.725 and 6.3. The defaults fall short on all three, Charlie by the most.

### Per round (10% commission, one target)
| bet | return of stake | standard deviation, in stakes | chance of a profit |
|---|---|---|---|
| alice | 87.23% | 0.94 | 46.2% |
| bob | 87.23% | 1.31 | 30.8% |
| charlie | 87.23% | 1.59 | 23.1% |
| alice + Extra | 83.29% | 1.00 | 46.2% |
| bob + Extra | 81.79% | 1.27 | 30.8% |
| charlie + Extra | 77.47% | 1.44 | 23.1% |

### Chance of being ahead (exact, flat stake)
| bet | 10 rounds | 50 rounds | 100 rounds | cannot cover a stake within 100 rounds, starting with 20 |
|---|---|---|---|---|
| alice | 28.7% | 16.6% | 10.2% | 32.2% |
| bob | 37.1% | 25.5% | 15.3% | 43.2% |
| charlie | 41.6% | 25.0% | 20.6% | 49.5% |
| alice + Extra | 28.6% | 11.8% | 4.9% | 49.8% |
| bob + Extra | 31.7% | 15.7% | 7.9% | 59.2% |
| charlie + Extra | 30.4% | 13.6% | 6.2% | 71.4% |

For Extra Bet rows, a stake is the full amount including the cost.

### Max win
The quote tests the highest upgrade of each target. With defaults, 10,000 chips on Charlie with the Extra Bet can pay up to 8 x its net part (72,000 cents at a 10% commission).

### Recompute after admin changes
```
mean_t = (1 - chance_t) * odds_t + chance_t * sum(level_i * weight_i) / sum(weight)
plain  = P_t * odds_t                       # of net stake
extra  = P_t * mean_t / (1 + cost/100)      # of net stake
of stake = result * (1 - commission)
```
Consider the Extra Bet only when `extra` exceeds `plain`; if the return of the stake is below 100% the expectation stays negative.

### Rounding
Odds such as 2.1 and 3.15 can leave a fraction of a cent, which is dropped.
