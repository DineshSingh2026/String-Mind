## Moderate: picking the target

### Rule 1: the target does not change the average
Chance is `(1 - edge) / target` and the prize is `net x target`, so the product is always `(1 - edge) x net`. A target is a choice of risk, not of value.

### Rule 2: set a floor above the commission
Require `floor(net x target) > stakeCents`. With commission c the break-even target is about `1 / (1 - c)`. Check it each time the commission changes.

### Rule 3: match the target to the session goal
- Few rounds, wanting a decent chance to be ahead: a target between 2 and 5.
- Wanting a small chance of a large gain: a high target, small stake, and an expectation of losing most rounds.
- Targets just above break-even look safe but need many wins to repay one loss: at 1.12 a win gains 8 cents on a 1000 cent stake and a loss costs 1000.

### Rule 4: ignore history
`resultMultiplier` values from earlier matches say nothing about the next. A run of low results does not make a high one due. Raising the target or the stake after losses cannot recover them on average.

### Rule 5: mind the limits
The quote refuses a target and stake whose win exceeds the max win per round. For large targets, compute `floor(net x target)` first and lower the stake if needed.

### Rule 6: count turnover
Every round costs on average `stake - 0.99 x net` at the default edge. Twenty rounds cost twenty times as much as one. When the owner gives a budget rather than a round count, fewer rounds lose less.

### Quick check of a result
`won` must be true exactly when `resultMultiplier >= targetMultiplier`, and the payout then equals `floor(net x targetMultiplier)`, however high the result was.
