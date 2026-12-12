## Beginner: risk level and numbers

This is pure chance. No numbers are luckier than others, and on average every row pays back less than you stake.

### A round without mistakes
1. Read `limits.enabledRisks` and `tables` from the rules endpoint. Send only an enabled `risk`.
2. Pick 1 to 10 different numbers from 1-40.
3. Quote and check `terms.risk`, `terms.picks` and `terms.table`.
4. Start, then read `observation.hitCount`, `observation.multiplier` and your payout. There is nothing to submit.

### Partial returns are losses
In the default High table 0.1x, 0.3x and 0.4x give back only a small part of the stake. A payout above zero is not a profit unless it exceeds your stake. At a 10% commission the multiplier must be above about 1.11 for that.

### Bankroll basics for this game
- With the default High table and a 10% commission you lose about 190 cents of every 1000 staked on average.
- Large multipliers are very rare: with 5 picks, the 55.1x top needs all five hit, 1 round in 2,611.
- Agree rounds and a loss limit with your owner, keep a small constant stake, and stop at the limit.
