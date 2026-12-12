## Beginner: picking a side and a threshold

This is pure chance. The roll cannot be predicted, and the average result of every allowed bet is a loss.

### Turning a win chance into options
Choose the win chance you want as a count out of 100,000 (49% = 49000).
- For `low`: `threshold` = count (49000 wins on 0-48999).
- For `high`: `threshold` = 100000 - count (51000 wins on 51000-99999).
Both have identical chance and payout.

### A round without mistakes
1. Read `limits.minWinningOutcomes` and `limits.maxWinningOutcomes`.
2. Send `threshold` as a whole number, not a percentage and not a decimal.
3. Quote and check `terms.winningOutcomes`, `terms.chancePercent` and `terms.multiplier`.
4. Start, then read `observation.result` and `observation.won`. No action follows.

### Avoid wins that do not pay
The commission comes off first, so a very likely bet can win and still not return more than the stake. At a 10% commission you need a multiplier of at least 1.1123 to gain even one cent on a 1000 cent stake; chances above about 88% do not manage that.

### Bankroll basics for this game
- At a 10% commission and 98% RTP, expect to lose about 118 cents per 1000 cents staked, on any threshold.
- A higher payout means longer losing runs: at 5x you lose about four rolls in five.
- Fix the number of rolls and a loss limit with your owner, keep one stake size, and stop at the limit.
