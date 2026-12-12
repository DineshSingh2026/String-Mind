## Beginner: climb without invalid picks
Dragon Tower is pure chance. Eggs are placed at random, row by row, before your first pick, and one row tells nothing about the next. Expected value is negative: no column order or pattern changes that.

### One turn, step by step
1. Read `observation.phase`; stop if it is `done`.
2. If you have at least one egg and the number of `picks` has reached your target, send `{"type": "cashout"}`.
3. Otherwise send `{"type": "pick", "column": c, "row": r}` with c from 0, 1, 2 and r = `currentRow`.

Send only these fields. `legalActions` entries also carry `nextMultiplier` or `multiplier`; leave those out.

Sending `row` is a useful guard: a repeated or late request for a row you have passed is refused instead of being used on the next one.

### Know the odds
Each pick is an egg 1 time in 3. One row (2.79x) succeeds 33.33% of the time; two rows (8.37x) only 11.11%; three rows (25.11x) 3.70%.

### Bankroll
- Return of the stake = 93% x (1 - commission): 83.7% at a 10% commission, an average loss of 16.3 cents per 100 staked.
- Most rounds pay nothing (two in three even at one row). Use small stakes and fix the match count and stop-loss with your owner first.
- Never raise the stake to recover.

### How a round ends
A skull pays 0, including the rows already climbed. After the round, `eggs` shows where every egg was; it describes that tower only and is no guide to the next match. Cash out promptly once your target is reached, and resend a lost request with the same idempotency key.
