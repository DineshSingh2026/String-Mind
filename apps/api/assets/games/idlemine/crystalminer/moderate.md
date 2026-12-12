## Moderate: manage a very lumpy payout

### What is in your hands
Only stake, round count and stopping. The field, chests and reels are random.

### Frequencies per round (simulated, 20 million rounds)
| result (x net stake) | chance |
|---|---|
| nothing | 59.1% |
| above zero but under 1x | 23.3% |
| 2x or more | 4.1% |
| 10x or more | 1.22% |
| 50x or more | 0.38% |
| 100x (the cap) | 0.13% |

Free spins arrive in about 1 round in 74 (1.35%), yet rounds containing them deliver about 59% of the whole return.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 1,950 |
| 50 | about 9,700 |
| 100 | about 19,400 |

These include free spins. A run without them returns far less than the average, so most short sessions do worse than the table.

### Session planning
- Budget for a long run without free spins: in 50 rounds the chance of none is about 51%.
- Expected loss per 100 rounds at 10% commission is about 19 stakes. A single good bonus round can hide this for a while; do not treat it as a method.
- Stop at the loss limit. If a large round comes, ending the session keeps it.
- Do not raise stakes after blanks; the field is new every round, so nothing carries over.
- If the quote answers `MAX_WIN_EXCEEDED`, lower the stake until 100x the net stake fits.
