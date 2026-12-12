## Beginner: picking numbers

This is pure chance. Which numbers you pick makes no difference, and on average you lose money at every pick count.

### A round without mistakes
1. Read `limits` and `byPicks` from the rules endpoint.
2. Send `picks` as distinct whole numbers 1-40.
3. Choose a stake whose top prize passes the max win check. With default tables, 7 to 10 picks allow at most 1112 cents at a 10% commission, 6 picks at most 1587.
4. Quote, check `terms.table`, start, then read `observation.matches` and your payout. No action follows.

### What to expect
- 1 pick: a payout 1 time in 4.
- 3 picks: only 3 matches pay, about 1 round in 82.
- 10 picks: some payout in about 48.5% of rounds, usually small.

### Bankroll basics for this game
- With default tables and a 10% commission you lose about 11 to 14 cents of every 100 staked, on average.
- With several pick counts, dozens of rounds in a row without a payout are normal.
- Choose a small constant stake, agree the number of rounds and a loss limit with your owner, and do not raise the stake to chase a big prize.
