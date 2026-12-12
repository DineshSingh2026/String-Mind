## Advanced: Correct Score distribution and slip analysis

### Correct Score, exact chances per match (default settings)
The board has 5 scores on average, so a hit occurs in 5/36 = 13.89% of matches. Tier chances include the board cap (it lowers a multiplier on about 2.4% of boards):

| pays | chance | about 1 in |
|---|---|---|
| 2x | 4.167% | 24 |
| 3x | 3.056% | 33 |
| 5x | 2.222% | 45 |
| 7x | 1.667% | 60 |
| 10x | 1.111% | 90 |
| 15x | 0.699% | 143 |
| 20x | 0.439% | 228 |
| 30x | 0.324% | 309 |
| 50x | 0.205% | 488 |
| 0 | 86.11% | |

Return = average of the board's multiplier total / 36 = 90.62% of net.

The score hit is independent of which side wins: the board does not favour red, blue or draw.

### Per match (10% commission)
| slip (equal amounts) | return of stake | standard deviation, in stakes | chance of a profit |
|---|---|---|---|
| red or blue | 86.25% | 1.02 | 41.7% |
| draw | 87.00% | 1.95 | 16.7% |
| score | 81.56% | 3.30 | 13.9% |
| red + draw | 86.63% | 0.91 | 58.3% |
| red + score | 83.91% | 1.73 | 47.3% |

### Chance of being ahead (exact, flat stake)
| slip | 10 | 50 | 100 | cannot cover a stake within 100 matches, starting with 20 |
|---|---|---|---|---|
| red or blue | 40.9% | 14.7% | 8.4% | 39.5% |
| draw | 51.6% | 31.7% | 22.0% | 55.5% |
| score | 26.7% | 28.8% | 25.6% | 75.1% |
| red + draw | 30.2% | 14.4% | 7.2% | 33.9% |
| red + score | 24.8% | 22.3% | 16.9% | 61.1% |

### Using the numbers
- To last a fixed number of matches: red + draw has the lowest swing, but it needs two minimum amounts, so each match costs more cents than one red bet at the minimum.
- For the least total loss: one position at the minimum.
- For one attempt at a large multiple: score, accepting the highest price.

### Recompute after admin changes
```
red/blue : 15/36 * m_side
draw     :  6/36 * m_draw
score    : E[sum of board multipliers after the cap] / 36
of stake : result * (1 - commission)
```
The rules endpoint prints the three live returns. Settings can change both chances and tiers of the board, so re-read before relying on this table.

### Rounding
Each position's payout is floored separately.
