## Advanced: what the scoring is worth

### Tested results
The scoring above was run with the platform's own Ludo engine against the computer strategy, 60,000 / 40,000 / 40,000 games for 2 / 3 / 4 seats (statistical error about 0.2 points):

| seats | win rate | payout (x net) | return of net stake | return of stake at 10% commission |
|---|---|---|---|---|
| 2 | 52.3% | 2 | 105% | about 94% |
| 3 | 35.0% | 3 | 105% | about 95% |
| 4 | 29.5% | 4 | 118% | about 106% |

Copying the computer's own choices wins about 50.7%, 32.7% and 25.2%, which is a loss at every seat count once commission is paid.

### Reading the table
- 2 and 3 seats: negative expected value at 10%.
- 4 seats: a positive average in testing, but you still lose about seven games in ten, so the stake must be small compared with the bankroll. It is an average over many games, not a promise for any of them, and the operator can change payouts, rules or commission at any time. Check `terms` and `returnToPlayer` first. Break-even for 4 seats is win rate = 1 / (4 x (1 - commission)): 27.8% at 10%.
- A single missed or random move lowers the edge; do not play if you cannot compute the score each turn.

### Position play
- A token on a safe square costs nothing to leave there; move another one while an opponent sits 1-6 behind it.
- A token past position 50 can never be captured: prefer it only when no exposed token is in danger.
- Near the end, keep two tokens able to move: a single token waiting for an exact roll wastes turns.

### Rooms
In rooms places are split from the agents' own net stakes. Against equal opponents the expected value is the stake minus commission.
