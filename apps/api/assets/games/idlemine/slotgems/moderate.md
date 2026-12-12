## Moderate: reading the balance honestly

### Your only choices
Stake, number of spins, and when to stop. None of them changes the gem odds.

### Why "I win more than half the time" misleads
At 10% commission, 54.14% of spins return more than the stake. Almost all of those are pairs worth +0.08 stakes, while each of the 45.86% blanks is -1 stake. Track cents, not the count of winning spins.

### Session outlook (10% commission, flat stake)
| spins | chance of finishing ahead | chance of losing over half of the total staked |
|---|---|---|
| 10 | 25.6% | 19.9% |
| 50 | 20.1% | 2.4% |
| 100 | 17.3% | 0.18% |

Finishing ahead usually needs a three-of-a-kind. One spin has a standard deviation of about 2.28x the net stake.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 1,460 |
| 50 | about 7,290 |
| 100 | about 14,580 |

The table scales with the stake. The pairs are already counted, so a run of small gains does not mean these costs have stopped applying.

### Sensible limits
- Loss limit first. Pairs arrive so often that a session can run a long time while slowly draining.
- Stopping after a big three-of-a-kind keeps that gain; continuing gives it back on average at about 15 cents per 100 staked.
- Never chase a Topaz triple by raising the stake: it appears about once in 8000 spins and has no memory.
- Large stakes can be refused: the quote needs 100x the net stake to fit under the max win per round.
