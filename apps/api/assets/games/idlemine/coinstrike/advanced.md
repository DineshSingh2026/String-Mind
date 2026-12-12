## Advanced: exact feature values

Calculated from the default weights: every symbol combination of the 3x3 grid, Pile of Gold included, and the Bonus Game as a Markov chain. A run of 18,000,000 rounds on the site's engine gave 95.95% +- 0.37%.

### Return by source (multiple of net stake)
| source | chance | return |
|---|---|---|
| paylines | 35.6% any line | 42.93% |
| Coin Strike | 3.92% | 21.60% |
| Bonus Game coins | 1.07% | 31.48% |
| total | | 96.01% |

### Paylines in detail
| symbol | winning lines per round | return |
|---|---|---|
| WILD_777 | 0.0030 | 1.51% |
| BELL | 0.0314 | 9.42% |
| BAR | 0.0598 | 11.97% |
| WATERMELON_GRAPES | 0.0892 | 14.27% |
| ORANGE_LEMON | 0.1007 | 4.03% |
| CHERRY | 0.1728 | 1.73% |

### Coins
A cash coin averages 3.20x. A coin on reel 1 or 3, jackpots included, averages 4.90x. Pile of Gold fires on 3.14% of rounds.

### Bonus Game
Strikes stick, so each stuck Strike leaves one free cell fewer on reel 2, while reels 1 and 3 stay open. A free cell on reel 1 or 3 lands with chance 5.5%, on reel 2 with 6.5%, per respin. Average length: 7.4 respins.

### Jackpots (average frequency of a paid coin)
| jackpot | about once in | return |
|---|---|---|
| GRAND 1000x | 24,400 rounds | 4.1% |
| MAJOR 150x | 4,900 rounds | 3.1% |
| MINOR 50x | 1,200 rounds | 4.1% |
| MINI 25x | 406 rounds | 6.2% |

These are included in the feature rows above. A session of a few hundred rounds should not expect GRAND, so its realistic return is nearer 92% of net stake or lower.

### Recomputing return of stake
Multiply 0.960 by (1 - commission): 0% gives 96.0%, 5% gives 91.2%, 10% gives 86.4%. Read the commission from the quote; the source split above does not change with it or with the stake.

### Spread and cap
Standard deviation about 8x net stake per round. The 10,000x cap was never reached in the simulation and has no practical effect on the return. An admin can only lower it (`limits.maxWinMultiplier`).

### Policy
Return of stake = 0.960 x (1 - commission), about 86.4% at 10%. Expected loss = rounds x stake x 0.136. There is no decision, seed, timing or stake system that changes this: expected value is negative.
