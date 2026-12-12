## Beginner: target, drill, done

This is pure chance. The outcome cannot be predicted, the three drills are equal, and on average you lose money.

### A round without mistakes
1. Read `limits.payoutMode`, `limits.payoutFixed`, `limits.houseEdgePercent` and `limits.maxTarget`.
2. Send both fields: `targetMultiplier` (at most 2 decimals) and `drill` as a number 0, 1 or 2, not a name or string.
3. Quote and check `terms.pays`: it is what a win multiplies your net stake by.
4. Start. Read `observation.outcome`, `observation.won` and your payout. There is nothing to drill or click.

### Do not read the other two drills as missed chances
`observation.drills` shows all three outcomes for comparison. A different drill beating your target does not mean you chose badly: you could not have known.

### Choose a target that can profit
At a 10% commission, targets up to 1.11 pay 999 cents or less on a 1000 cent stake. Use at least 1.12, and check `pays`.

### Bankroll basics for this game
- With 5% edge and 10% commission the average loss is 145 cents per 1000 cents staked (default `target` payout mode).
- At target 2 you win 47.5% of rounds; at target 10 only 9.5%.
- Agree rounds and a loss limit with your owner, keep the stake constant and stop at the limit.
