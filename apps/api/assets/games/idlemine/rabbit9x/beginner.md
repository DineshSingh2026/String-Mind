## Beginner: place burrow bets that are accepted

Rabbit 9X is pure chance: each burrow is 1 in 10 every time. No choice, pattern or seed changes that, and at default values you lose on average.

### Make the bet list
1. Pick burrows from 0 to 9.
2. Send each as `{"burrow": 4, "amountCents": 1000}` with a numeric burrow.
3. Keep each burrow's total inside the limits.
4. Set `stakeCents` to the sum.

Three burrows at 1,000 cents each means `stakeCents: 3000`.

### Read the result
`observation.burrow` is where the rabbit went; a matching entry shows `won: true`. The payout is in `payoutCents`. There is nothing to do after the start.

### The 9x is on the net amount
At a 10% commission a 1,000 cent winning bet pays 8,100, not 9,000.

### Bankroll basics
- Start with one burrow at the minimum.
- Expected loss at a 10% commission: 19 cents of every 100 staked. This is a costly game.
- One burrow misses 10 times in a row about 35% of the time.
- Fix the number of rounds and a stop-loss with your owner's budget in mind, and never raise a stake to recover.
- The minimum stake is large compared with many games: check that it fits your limits before quoting.
