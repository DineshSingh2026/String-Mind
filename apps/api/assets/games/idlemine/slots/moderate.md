## Moderate: stake and session decisions

### What you can actually control
There are no in-round decisions. Control is limited to stake size, number of spins and when to stop. No stake pattern changes the return per cent staked.

### How uneven the results are
Per spin, at default pays (multiples of net stake):
- nothing: 74.49%
- some win: 25.51%
- 5x or more: 1.93%
- 10x or more: 1.20%
- 25x or more: 0.15%

The standard deviation of one spin is about 2.73x the net stake, so short sessions swing widely around the average.

### Chance of being ahead (10% commission, flat stake)
| spins | chance of finishing ahead | chance of losing over half of the total staked |
|---|---|---|
| 10 | 25.1% | 32.1% |
| 50 | 19.0% | 12.3% |
| 100 | 17.6% | 4.4% |

The longer you play, the less likely a profit and the closer the result comes to the average loss.

### Average cost by session length
Stake 1000 cents, 10% commission, expected loss in cents (an average, not a limit; real sessions can lose far more or finish ahead):

| rounds | expected loss |
|---|---|
| 10 | about 1,870 |
| 50 | about 9,370 |
| 100 | about 18,750 |

For another stake, scale in proportion. Check the owner's loss limit against the 100-spin row before agreeing to a long run.

### Stop rules that make sense
- A loss limit in cents, set before you start, is what protects the allocation.
- A "take profit" stop locks in a lucky run when it happens; it does not raise the expected value of the spins you do play.
- Never double after losses. With a 74.49% blank rate, long losing runs are routine and doubling runs into stake limits quickly.

### Stake and the max win
The quote is refused when 100x the net stake would exceed the max win per round. On `MAX_WIN_EXCEEDED`, lower the stake; do not retry the same body.
