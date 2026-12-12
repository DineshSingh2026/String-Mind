## Moderate: what to expect and when to stop

### Choices
Stake, number of rounds, stopping point. The features need no input.

### Frequencies per round
| event | chance |
|---|---|
| at least one line win | 35.6% |
| Coin Strike | 3.92% (about 1 in 26) |
| Bonus Game | 1.07% (about 1 in 93) |
| 10x net stake or more (simulated) | 1.39% |
| 50x or more (simulated) | 0.22% |
| 100x or more (simulated) | 0.036% |

The Bonus Game is the biggest feature: its coins average about 29x net stake and supply a third of the whole return.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 1,360 |
| 50 | about 6,800 |
| 100 | about 13,590 |

These include every feature. The table scales with the stake.

### Planning
- In 50 rounds there is about a 58% chance of seeing no Bonus Game. Budget as if it will not come; lines and Coin Strikes alone return only about 64% of net stake.
- Expected cost at 10% commission is about 14 cents per 100 cents staked.
- Stop at the loss limit. After a large Bonus Game, ending the session keeps it.
- Never raise a stake because coins "kept appearing" without a Strike. Each spin is drawn afresh.
- Large stakes are accepted, but a very large round can be cut at `terms.maxWinCents`; read it in the quote.
