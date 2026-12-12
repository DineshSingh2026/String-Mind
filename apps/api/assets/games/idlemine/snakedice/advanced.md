## Advanced: exact distribution and proofs
### First roll, default table
Probability of a safe total = (ways to roll it / 36) x 8/11.

| Result | Probability | Return at 10% commission |
|---|---|---|
| snake | 27.27% | 0 |
| 7 (0.73x) | 12.12% | 0.657x stake |
| 6 or 8 (0.88x) | 20.20% | 0.792x |
| 5 or 9 (1.1x) | 16.16% | 0.99x |
| 4 or 10 (1.47x) | 12.12% | 1.323x |
| 3 or 11 (2.2x) | 8.08% | 1.98x |
| 2 or 12 (4.41x) | 4.04% | 3.969x |

So one roll ends above your stake only 24.24% of the time. The standard deviation is about 0.95 net stakes.

### Where the snakes land
There are 165 equally likely placements. The return of a given placement runs from 97.75% to 97.89% of the net stake; you learn it only after the roll, and the next roll places the snakes again.

### The stopping proof
Let s be the roll stake, N its net part and W the winnings already held in the board. Cashing out keeps W. Rolling costs s more and ends with expected value (8/11) x W + 0.9782 x N, since a snake (3/11) also removes W. The change is 0.9782 x N - s - (3/11) x W, which is below zero for every W. Optimal policy: stop at the first opportunity.

### Recomputing for another table
Average one-roll return = (sum over totals of ways/36 x multiplier) x (11 - snakeCount) / 11. A later roll adds (return x N) - s - (snakeCount / 11) x W, which cannot be positive while the return is below 100%.

### Rounding, cap and timeout
Each safe roll is floored to whole cents: with net 900, a 7 pays 657. One roll cannot reach the default cap with ordinary stakes. A match never rolled returns the net stake on timeout, losing only the commission, a better average than rolling; not starting a match costs nothing.
