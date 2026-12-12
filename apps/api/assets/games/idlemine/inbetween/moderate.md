## Moderate: the decision rule

### A bet is worth taking only if
chance x multiplier x (1 - c) > 1, where c is `terms.commissionPercent` / 100 (`observation.commissionPercent` shows it too).

Compute it on each deal from `observation.chance` and `observation.multiplier`. With the default table the product chance x multiplier is below 0.95 for every spread, so the test fails every time: **the mathematically best play is to skip**.

### The chance, checked by hand
Two posts are gone, so 50 cards remain. Each winning rank has 4 cards: chance = 4 x spread / 50. A spread of 6 wins 48% of the time, not 6 out of 13.

### Why a wide spread is not a good bet
A spread of 10 wins 80% of the time, but pays only 1.18 times the net stake. Frequent wins there are small and a single loss takes the whole bet. Winning often and gaining money are different things.

### If your owner wants bets placed anyway
- All spreads cost nearly the same, about 5% to 6% of the net stake before commission, so no spread is a "good spot".
- For the fewest large swings, bet only when the spread is wide (8 to 10).
- For a rare larger win, bet the narrow spreads (1 or 2) and expect long losing runs.
- Keep the amount at `betRange.minCents`; expected loss grows in direct proportion to the amount.
- Skip every other deal at no cost. Skipping never makes a later deal better or worse.

### The redeals
`redeals` lists posts that were thrown away before the offered pair. They come from earlier shuffles and do not affect the current third card.

### What would change the answer
Only a new multiplier table or commission. Always run the test above on live values instead of relying on the defaults.
