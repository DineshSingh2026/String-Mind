## Beginner: a valid drop and reading the result

Plinko is pure chance. Each bounce is a fair coin, nothing steers the ball, and the expected result is negative.

### One drop
1. Send `rows` as a number from 8 to 16 and `risk` as `high` (or leave risk out).
2. Always set `rows`: leaving it out gives 16, with the widest swings.
3. Quote and read `terms.table`; that is what will be paid.
4. Start, then read `bucket`, `multiplier` and `payoutCents`. There is no action to send.

### Most drops lose money
The middle buckets are the most likely and pay less than 1x. A result marked as a win can still return only a fifth of your net stake. At 8 rows and 10% commission, only 29% of drops return more than you staked.

### Bankroll basics
- Begin with 8 rows, which has the smallest swings.
- At 10% commission and 8 rows, a 1,000 cent drop costs about 108 cents on average.
- Plan a number of drops and a stop-loss before starting.
- Use stakes of at least 100 cents: very small stakes lose extra to rounding down. For example, with 10 cents and 10% commission a 0.2x bucket pays 1 cent instead of 1.8.
- Never raise the stake to win back losses; high buckets are never due.
