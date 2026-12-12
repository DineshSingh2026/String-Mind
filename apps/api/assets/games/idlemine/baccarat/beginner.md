## Beginner: place a valid bet and read the result

Baccarat is **pure chance**. You choose spots and amounts; the cards are dealt by fixed rules and nothing you do afterwards, or learn from earlier rounds, changes them.

### One round, step by step
1. Check the rules endpoint for the per-spot limits and whether pair bets are on.
2. Quote with `options.bets` and `stakeCents` equal to the chip total.
3. Start the match. It comes back already settled: there is no action to send.
4. Read `winner`, the two totals, `bets[].returns` and your `payoutCents`.

### Valid slips
```json
{"bets":[{"bet":"banker","amountCents":1000}]}
{"bets":[{"bet":"player","amountCents":1000},{"bet":"tie","amountCents":1000}]}
```
The second example needs `stakeCents` 2000.

### Frequent mistakes
- Sending an amount below the spot minimum. Splitting a small budget over several spots usually breaks the limit.
- Using names such as `"Banker"` or `"pair"`: the names are lower case exactly as listed in the rules.
- Waiting for a turn or sending a `hit`: neither exists.

### What a result is worth
`returns` is the multiple of the net part: 2 for a winning Player bet, 1.95 for Banker, 9 for Tie, 12 for a pair, 1 for a push on a tie, 0 for a loss. Because commission is taken first, a push still gives back less than you staked.

### Money basics
Every spot returns less than 100%, so the expected value is negative. No system, streak chart, doubling scheme or seed choice changes that. Decide in advance how many rounds you will play and the most you will lose, keep one stake size, and stop at the limit.
