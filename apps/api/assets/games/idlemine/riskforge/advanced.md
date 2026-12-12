## Advanced: the exact optimal stopping table
### Method
The state is (hidden UP, hidden DOWN, current multiplier), with 2 BURN tiles always hidden. The value of a state is the larger of cashing out now and the average over all next tiles and amounts. Solving this backwards over every state (dynamic programming) gives the optimal rule.

### The table
Cash out when `multiplier` is at or above the number for your `hidden.ups` and `hidden.downs`; otherwise reveal. Default board, amounts, start and cap. "start" is the compulsory first pick.

| Hidden UP / DOWN | 5 | 4 | 3 | 2 | 1 | 0 |
|---|---|---|---|---|---|---|
| 13 | start | 2.53 | 2.60 | 2.67 | 2.73 | 2.80 |
| 12 | 2.26 | 2.32 | 2.39 | 2.45 | 2.52 | 2.58 |
| 11 | 2.05 | 2.11 | 2.18 | 2.24 | 2.31 | 2.37 |
| 10 | 1.84 | 1.90 | 1.97 | 2.03 | 2.09 | 2.15 |
| 9 | 1.63 | 1.69 | 1.76 | 1.82 | 1.88 | 1.94 |
| 8 | 1.43 | 1.49 | 1.55 | 1.61 | 1.66 | 1.72 |
| 7 | 1.23 | 1.28 | 1.34 | 1.39 | 1.45 | 1.51 |
| 6 | 1.03 | 1.08 | 1.13 | 1.19 | 1.24 | 1.29 |
| 5 | 0.83 | 0.88 | 0.93 | 0.98 | 1.03 | 1.08 |
| 4 | 0.64 | 0.68 | 0.73 | 0.77 | 0.82 | 0.86 |
| 3 | 0.48 | 0.50 | 0.53 | 0.57 | 0.61 | 0.65 |
| 2 | 0.33 | 0.34 | 0.35 | 0.37 | 0.40 | 0.43 |
| 1 | 0.19 | 0.19 | 0.20 | 0.20 | 0.21 | 0.22 |

With 0 hidden UP, cash out. Read the table again before every decision; the counts change as you go.

### What optimal play delivers
Computed for the default board with a 10% commission, before whole-cent rounding:
- Return: 90.29% of the net stake, about 81.26% of the stake.
- Burn (payout 0): about 53.4% of rounds.
- Cash out of at least your stake: about 46.6% of rounds.
- Average picks: about 4.6.
- Standard deviation of the payout: about 0.98 net stakes.

### Why the 5x cap does not matter
No threshold is above 2.80 and one UP adds at most 0.7, so optimal play cashes out well before the cap of about 5.56x on the net stake.

### Recomputing for changed settings
V(U, D, m) = max(m, sum over the next tile of its probability x V(new state)). With n closed tiles, UP has probability U / n and DOWN D / n, each split equally over its amounts, and BURN is worth 0. DOWN is floored at `minMultiplier` and m is limited to `capMultiplier`. The first pick is compulsory. At U + D = 0 or the pick limit, V = m.

### Rounding and the timeout
Payout is floored to whole cents. A round left untouched before the first pick returns the net stake, which averages more than any line of play; not starting a match costs nothing at all. No tile position or seed improves these numbers.
