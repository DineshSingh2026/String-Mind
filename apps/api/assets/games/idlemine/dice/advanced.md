## Advanced: exact odds, variance and session risk

### Distribution of two dice
| total | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ways of 36 | 1 | 2 | 3 | 4 | 5 | 6 | 5 | 4 | 3 | 2 | 1 |

So under = 15/36, seven = 6/36, over = 15/36.

### Break-even multipliers
A pick is worth nothing on average when multiplier x (1 - c) x p = 1, with c the commission as a fraction. At c = 0.10:

| pick | break-even multiplier | default |
|---|---|---|
| under / over | 2.667 | 2 |
| seven | 6.667 | 5 |

At the default values you are paid 75% of the fair price on every pick.

### Per round figures (default multipliers, 10% commission)
| pick | expected return of stake | standard deviation, in stakes |
|---|---|---|
| under / over | 75% | 0.89 |
| seven | 75% | 1.68 |

### Chance of being ahead (exact, flat stake)
| rounds | under / over | seven |
|---|---|---|
| 10 | 19.5% | 22.5% |
| 50 | 2.9% | 11.7% |
| 100 | 0.27% | 6.3% |

Starting with 20 stakes and playing up to 100 rounds, the chance of no longer being able to afford a stake is 79% for under/over and 75% for seven.

### What this means
- The more rounds you play, the closer your result gets to a 25% loss of everything staked.
- Splitting across several matches (for example one under and one over) is not a hedge: they are independent rolls.
- Doubling after a loss does not change the 75%: it only raises the amount staked, so it raises the expected loss.
- The one strategy that minimises expected loss is the smallest stake for the fewest rounds, including zero.

### Recompute after a change
```
net = stake - ceil(stake * pct / 100)
pay = floor(net * multiplier)
EV  = ways/36 * pay - stake
```
Run it for all three picks with the live multipliers. At very small stakes the floor and ceil can cost a few cents, so check with your real stake.
