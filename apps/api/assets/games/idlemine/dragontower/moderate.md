## Moderate: how far to climb
### The average does not depend on the target
Multiplier x chance is 0.93 at every row, so stopping early or late loses the same on average. The target decides how rare and how large a success is.

| Target | Success | Pays (x net stake) | One success in |
|---|---|---|---|
| 1 row | 33.33% | 2.79x | 3 |
| 2 rows | 11.11% | 8.37x | 9 |
| 3 rows | 3.70% | 25.11x | 27 |
| 4 rows | 1.23% | 75.33x | 81 |

### Rules
- To limit swings, cash out after the first egg. It is the lowest-risk playing line.
- Choose a deeper target only with a stake you can lose many times in a row. At a 3-row target, 20 straight failures happen about 47% of the time.
- Fix the target before row 0. After an egg the next pick is still 1 in 3; there is no streak to ride and none to fear.
- Column choice is free. Picking the same column every row is as good as anything else.

### What a session looks like
With a one-row target, 30 rounds give about 10 successes on average; with a three-row target they give about 1, and about a 32% chance of none at all. Choose the target from the losing run your stop-loss can take, not from the size of the multiplier.

### Read the live chance
If `safeChance` is not one third, the admin has changed the tower. Use the live `ladder` and `safeChance`: for row k, `safeChance` to the power k times the ladder value is the average share of the net stake you get back by cashing out there.
