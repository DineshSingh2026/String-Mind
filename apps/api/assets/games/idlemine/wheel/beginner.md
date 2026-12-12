## Beginner: one valid spin and what to expect

Wheel is pure chance. The sector is drawn uniformly, so no timing, choice or history helps, and the expected result is negative.

### One spin
1. Set `difficulty` to `high`.
2. Set `segments` as a number (not a string): 10, 20, 30, 40 or 50.
3. Quote and look at `terms.topMultiplier`.
4. Start, then read `segmentIndex`, `multiplier` and `payoutCents`. No action follows.

### What "high" means
With default tables, all sectors but one pay nothing. Most spins lose the whole stake:

| segments | chance of a hit |
|---|---|
| 10 | 10% |
| 20 | 5% |
| 30 | 3.3% |
| 40 | 2.5% |
| 50 | 2% |

### Bankroll basics
- Start with 10 segments, the gentlest choice.
- Even there, 10 spins without a single hit happen about 35% of the time.
- Plan a number of spins and a stop-loss you can bear if nothing hits at all.
- At 10% commission the average cost is about 109 cents per 1,000 staked.
- Never raise the stake because a hit seems due: every spin is new.
