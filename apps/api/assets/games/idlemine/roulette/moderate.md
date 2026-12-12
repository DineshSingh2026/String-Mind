## Moderate: bet selection and slips to avoid

### Rule 1: skip the basket
It returns 35/38 of the net stake; every other bet returns 36/38. A straight, split or street on the same numbers is cheaper per cent staked.

### Rule 2: every other bet has the same price
So choose by how often you want to be paid:

| bet | hit chance |
|---|---|
| even-money | 47.4% |
| dozen / column | 31.6% |
| line | 15.8% |
| corner | 10.5% |
| street | 7.9% |
| split | 5.3% |
| straight | 2.6% |

### Rule 3: check that a win is really a win
Because the commission is taken off the whole slip, a bet that wins can still return less than you staked. With equal amounts and a 10% commission:
- `red` plus `black` always loses: one side returns 90% of the stake, and `0` or `00` pays nothing.
- All three dozens (or columns) always lose.
- Straight bets on k numbers profit on a hit only while k is 32 or less. With 33 or more, every spin loses.

Before sending a slip, compute for your covered pockets the sum of floor(net part x (odds + 1)) and compare it with the stake. If no pocket exceeds the stake, do not send it.

### Rule 4: hedging does not reduce the price
Adding bets changes how often something comes back, not the average share returned. A larger slip loses more money.

### Rule 5: session size
Without basket bets, expected loss = spins x stake x (1 - 0.9474 x (1 - commission)). Choose spins and stake so this number is acceptable to your owner, then stop at it. Past pockets in your history have no bearing on the next spin.
