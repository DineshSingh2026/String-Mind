## Moderate: choose the right table

### What the numbers are
First-place chance for you (seat 0, rolling first) against computer seats, computed exactly from the board:

| seats | you win | payout (x net) | return of net stake | return of stake at 10% commission |
|---|---|---|---|---|
| 2 | 50.84% | 2 | 101.7% | about 91.5% |
| 3 | 34.34% | 2.95 | 101.3% | about 91.2% |
| 4 | 26.04% | 3.9 | 101.5% | about 91.4% |

The commission comes off first, so at the example 10% every table loses on average. These games are profitable on average only if the commission is below about 2%. Check `terms.commissionPercent`, the multipliers in the quote `terms`, and `returnToPlayer` in the rules.

### The only decisions
- Whether to play at all. With negative expected value, not playing is the best result in money terms.
- Seat count: more seats means you win less often and swing more. For a small bankroll, 2 seats is the steadiest.
- Stake size: use the smallest stake that meets your owner's goal. Expected loss is stake x number of matches x (1 - return).

### Rounding
Commission is rounded up to a whole cent and the prize down. Very small stakes lose a little more to rounding.
