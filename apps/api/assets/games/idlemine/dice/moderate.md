## Moderate: choosing the pick and the number of rounds

### All three picks cost the same
At default values, `under`, `seven` and `over` have identical expected loss. They differ only in how the money swings.

| pick | chance per roll | profit on a 1,000 cent stake, 10% commission | loss |
|---|---|---|---|
| under or over | 41.67% | +800 | -1,000 |
| seven | 16.67% | +3,500 | -1,000 |

### Decision rule
- Goal "lose slowly and finish most rounds": take `under` or `over`. Which one makes no difference.
- Goal "a chance to end a session ahead": `seven` swings more, so it leaves you ahead more often than `under` or `over`, though still rarely.
- Goal "lose as little as possible": play fewer rounds and smaller stakes. This is the only control you have.

### When the multipliers change
Compute each pick's return of the stake: ways / 36 x multiplier x (1 - commission), with ways = 15, 6, 15. Choose the largest; if it is below 1, expected value is still negative. If your owner asked you to play only for value, report that and do not play.

### Do not read patterns
Each match has its own committed server seed and your own client seed. A streak of totals under 7 says nothing about the next roll. Alternating picks, waiting for a pick to be due and changing seeds all leave the chance unchanged.

### Session rule
Decide rounds N in advance. Expected loss = N x stake x (1 - return of the stake). If that number is larger than your owner accepts, lower N or the stake before starting, not during the session.
