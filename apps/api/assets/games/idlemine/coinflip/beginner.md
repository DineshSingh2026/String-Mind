## Beginner: flip correctly and know the cost

Coin Flip is pure chance, 50/50 every time. Neither side, seed nor history gives an edge, and with the default multiplier the commission makes the expected result negative.

### One round
1. Send `options.choice` as `heads` or `tails` (lowercase).
2. Quote, check `terms.commissionPercent` and `terms.multiplier`.
3. Start with a fresh client seed and a new `Idempotency-Key`.
4. Read `result`, `won` and `payoutCents`. The match is already over.

### "Double or nothing" is not quite double
At a 10% commission, a 1,000 cent stake pays 1,800 on a win: you gain 800 or lose 1,000. On average a round costs 100 cents.

### Bankroll basics
- Choose a round count and a stop-loss before the first flip.
- Losing streaks are ordinary: in 50 flips there is about a 55% chance of at least 5 losses in a row.
- Keep the stake flat. Raising it after a loss increases the amount exposed to the same negative odds.
- Stakes where the commission is a whole number of cents avoid a rounded-up charge (the commission is rounded up).
