## Advanced: expected value by component

All values exact from the default weights (total weight 10000).

### Contribution of each tier
| tier | one in | return contribution |
|---|---|---|
| 0.5x | 6.25 | 8.0% |
| 1x | 12.5 | 8.0% |
| 2x | 25 | 8.0% |
| 3x | 40 | 7.5% |
| 5x | 62.5 | 8.0% |
| 10x | 125 | 8.0% |
| 20x | 333 | 6.0% |
| 50x | 1000 | 5.0% |
| 100x | 3333 | 3.0% |
| prize tiers total | | 61.5% |
| x10 bonus (1.5% x 10) | 66.7 | 15.0% |
| x100 bonus (0.15% x 100) | 667 | 15.0% |
| total | | 91.5% |

The two bonus symbols provide 30 of the 91.5 points, about a third of everything the game gives back, while appearing on under 2% of cards.

### How much comes from rare cards
Results from 10x upward (the 10x to 100x tiers and every card with a bonus) happen on under 3% of cards but carry most of the upside:
- tiers of 10x and above: 22 points of the 91.5
- bonus symbols: 30 points
- everything below 10x: 39.5 points

### What a typical run sees
Without any bonus symbol the cards return only 61.5% of net stake on average. A session of a few dozen cards usually contains no x100 at all, so its realised return is usually well below the headline.

### Recompute after a change
With W = total tier weight:

R = sum(weight x multiplier) / W + x10Chance/100 x x10Multiplier + x100Chance/100 x x100Multiplier

Return of stake = R x (1 - commission). Read `prizeTable` (`tiers`, `bonus`, `topMultiplier`) before each session.

### Combined results
Prize and bonus are independent, so P(nothing) = 0.6667 x 0.9835 = 65.57%. The 200x card (100x tier plus x100 bonus) has chance 0.03% x 0.15%, about 1 in 2.2 million: never include it in a plan.

### Stake choice against the cap
The quote requires floor(net stake x top multiplier) to fit under the max win per round, so with a 200x top the largest accepted net stake is about that limit divided by 200. A smaller stake changes no probability.

### No edge available
Card numbers, cell positions and decoy values carry no information about the next card; each card is drawn from its own committed stream with your seed. At 10% commission the stake returns 82.35% and expected loss is 0.1765 x total spent.
