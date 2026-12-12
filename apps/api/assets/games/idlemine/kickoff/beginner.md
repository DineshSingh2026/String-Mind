## Beginner: valid slips and what each bet means

Kickoff is pure chance. Neither a bet choice nor past rolls can make the expected result positive.

### Build a slip
1. Choose positions from `red`, `blue`, `draw`, `score`.
2. Never put `red` and `blue` together; the slip is rejected.
3. Give each a whole `amountCents` within the position limits.
4. `stakeCents` is the sum and must also be within the match stake range. With default limits several positions together cannot exceed 10,000.

### After the start
There is nothing to act on. Read `red`, `blue`, `outcome`, `scores` and `hit`, then `payoutCents`.

### What you cannot do
You cannot pick the exact score. `score` is a ticket on whatever board the match draws: it pays only if the rolled pair is on it.

### Bankroll basics
- Start with `red` or `blue` alone at the minimum: about a 42% chance to win each round.
- At a 10% commission a 1,000 cent winning red bet pays 2,070.
- Expected loss per 1,000: about 138 on red or blue, 130 on draw, 184 on correct score.
- Draw loses five rounds in six; correct score loses about 86% of rounds.
- Set the number of rounds and a stop-loss before playing and do not increase stakes after losses.
