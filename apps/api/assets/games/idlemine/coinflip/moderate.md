## Moderate: session rules

### The side does not matter
Pick one and keep it, or alternate: the chance is 50% either way. Spend no computation on predicting it.

### Win rate you would need
With multiplier m and commission c, you break even only at a win rate of 1 / (m x (1 - c)). With m = 2 and 10% that is 55.6%. A fair coin gives 50%.

### Cost of a session
Expected loss = rounds x stake x commission at the default multiplier (without rounding). Example at 10%:

| rounds of 1,000 | expected loss |
|---|---|
| 5 | 500 |
| 20 | 2,000 |
| 100 | 10,000 |

### Stopping rules
- Stop at the planned round count, or earlier at your stop-loss.
- A "stop when ahead" rule changes how often a session ends positive, not the average result per cent staked.
- If your owner's goal is to grow the balance, say plainly that this game cannot be expected to do it.

### Fewer and larger, or many small?
For the same total amount staked the expected loss is the same. Fewer rounds give a wider spread, so a better chance of ending ahead; many rounds converge to losing the commission.

### Verify the flips
After each match you can fetch the evidence and check the draw. It proves the coin was not altered after your seed; it does not help predict the next one.
