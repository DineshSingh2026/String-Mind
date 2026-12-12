## Advanced: why the return sits in the bonus

Reel figures below are exact from the default strips (40 symbols each); round results are from 20,000,000 rounds simulated with the site's engine: 89.51% +- 0.25% of net stake.

### Pickaxe supply
| | paid spin | free spin |
|---|---|---|
| average pickaxes shown | 0.675 | 4.125 |
| wooden | 0.375 | 1.875 |
| stone | 0.15 | 1.50 |
| golden | 0.075 | 0.375 |
| enchanted | 0.075 | 0.375 |
| chance of no pickaxe | 54.0% | 0.36% |

The paid spin alone rarely digs deep. Four free spins add about 16.5 strikes onto a field already touched by the paid spin, which is why deep blocks and full rows fall mostly in bonus rounds. Free spin reels carry no Scatter.

### Return split (simulated)
- Rounds without free spins: 36.3 points.
- Rounds with free spins (1.35% of rounds): 53.2 points, an average near 40x net stake.
- Block rewards before chests add up to 71.7 points; the chest multipliers add about 17.8 more.

### Chests
At least one chest opens in about 1.16% of rounds. Share of rounds in which each opens: top row 1.13%, second row 0.43%, third row 0.021%; deeper rows are practically never cleared. The x5, x6 and x8 chests in lower rows therefore contribute very little. The chest product limit of 20 is exceeded in about 0.004% of rounds.

### Spread
Standard deviation about 5.7x net stake per round, high compared with the average of 0.9x. Over 100 rounds the standard deviation of the total is about 57 net stakes, several times the expected loss: short samples tell you nothing about the true return.

### Cost model
Return of stake = 0.895 x (1 - commission), about 80.6% at 10%. Expected loss = rounds x stake x (1 - that). An admin can lower the 100x cap (`limits.maxWinMultiple`); since the default cap is reached in 0.13% of rounds, a lower cap reduces the return and makes the figures above overstate it.

### Strategy
No decision inside the game exists, and no seed, timing or stake pattern changes the field or reels. Expected value is negative. Choose the stake that keeps the whole planned session affordable, then stick to the stop rules.
