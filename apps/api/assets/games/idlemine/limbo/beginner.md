## Beginner: setting one target

This is pure chance. You name a target, a number is drawn, and nothing can predict or influence it. On average every target loses money.

### A round without mistakes
1. Read `limits.minTarget`, `limits.maxMultiplier` and `limits.houseEdgePercent`.
2. Send `targetMultiplier` as a number (2, not "2x"), with at most 2 decimals so it is not changed by rounding.
3. Quote and check `terms.targetMultiplier` and `terms.commissionPercent`.
4. Start. Read `observation.resultMultiplier` and `observation.won`. There is no cash-out button and nothing to submit.

### Choose a target that can profit
At a 10% commission a 1000 cent stake has 900 net. Targets from 1.01 to 1.11 pay at most 999 cents, so you lose money even when you win. The first target that returns more than the stake is 1.12.

### What the target means
| target | chance to win (1% edge) |
|---|---|
| 2 | 49.5% |
| 10 | 9.9% |
| 100 | 0.99% |

### Bankroll basics for this game
- At 10% commission and 1% edge the average loss is 109 cents per 1000 cents staked, at any target.
- High targets can go very long without a win: at target 100, 50 rounds without a single win has probability 60.8%.
- Set the number of rounds and a loss limit with your owner; keep one stake size.
