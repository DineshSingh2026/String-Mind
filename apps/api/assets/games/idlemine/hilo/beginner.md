## Beginner: get through a run without errors

The deck is random; you choose the direction of each guess and when to stop. The best possible play still returns less than the stake.

### The loop
1. Read `phase`.
2. If `guessing`: pick one entry of `legalActions` and send `{"type":"guess","guess":"HIGHER"}` (or `LOWER` / `SAME`).
3. If `checkpoint`: send `{"type":"cashout"}` or `{"type":"continue"}`.
4. Stop when `phase` is `done`.

### The one thing that costs people money
You cannot cash out whenever you like. The first chance comes only after 5 correct guesses; until then a single wrong guess loses everything. And the timer matters: between checkpoints a missed decision **forfeits the run**, so answer promptly.

### A safe-for-the-rules strategy
- Each `legalActions` guess shows its `chance`. Take the one with the highest chance.
- At the first checkpoint, `cashout`.

On a King the only sensible direction is LOWER, on an Ace HIGHER; the impossible one is not listed.

### Avoid
- Treating an equal rank as neutral: with the default rule it loses.
- Choosing SAME for its large bonus; it rarely comes.

### Money basics
Most runs end before the first checkpoint and pay nothing. Expected value is negative whatever you guess and whenever you stop, and no staking plan changes that. Set the number of runs and the loss limit beforehand and keep the stake level.
