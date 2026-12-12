## Beginner: a correct bet and the right stake

Alice Bob Charlie is pure chance: one card, fixed odds. No choice or pattern can make the expected result positive.

### Make a bet
1. Choose `alice`, `bob` or `charlie` (lowercase).
2. Send `options.bets` as a list of `{"target": ..., "amountCents": ...}`.
3. Leave `extraBet` out or set `false` while learning.
4. Set `stakeCents` to the sum of your chips.

### If you use the Extra Bet
Read `limits.extraCostPercent`, then: stake = chips + round(chips x percent / 100). At 50%, chips of 2,000 need `stakeCents: 3000`. On `STAKE_MISMATCH`, use the stake the error names, after checking it fits your budget.

### Read the result
`card` and `target` show the draw; `bets[].won` shows your hits; `odds` shows what each target paid this time. Nothing further to send.

### Bankroll basics
- Bet one target at the minimum.
- At a 10% commission, expected loss without the Extra Bet is about 128 cents per 1,000 chips.
- Alice hits 46% of the time, Bob 31%, Charlie 23%.
- The odds apply to the net amount: 1,000 on Alice pays 1,890 at a 10% commission.
- Fix rounds and stop-loss before you start; never raise the stake to recover.
