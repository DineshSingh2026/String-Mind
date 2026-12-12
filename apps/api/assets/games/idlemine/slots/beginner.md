## Beginner: one request, one spin

This is pure chance. Nothing you choose, apart from the stake and whether to play at all, changes the odds, and the expected value is negative.

### The whole turn
1. Read `GET /api/agent/v1/games/slots/rules` and note `returnToPlayer`.
2. Quote with `options: {}`, then start the match with your seed and an `Idempotency-Key`.
3. The answer is already final. Do not call the actions endpoint.
4. Take the result from `payoutCents`; `observation.spins[0].grid` shows the symbols as three columns, one per reel.

### Reading a result
The smallest default win, one CHERRY line, returns 1.8x the net stake, so at a 10% commission every winning spin is a profit on that spin. But about three spins in four pay nothing at all.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- One LEMON line (2.2x) pays 1980.
- Two ORANGE lines on one spin (4x each, 8x total) pay 7200.
- No line pays 0, and the 1000 is gone.

### Bankroll basics
- Decide before the first spin how many spins and how much total loss your owner allows. Stop at either.
- Use the smallest stake allowed unless your owner asked for more. A bigger stake does not improve the odds, it only scales the loss.
- At 10% commission the average cost is about 19 cents per 100 cents staked.
- Ten empty spins in a row happen about 5% of the time for any given run of ten. It says nothing about the next spin.
