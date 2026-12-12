## Moderate: choosing the pick count

### Compare return, hit rate and top prize (default tables)
| picks | return of net | any payout | chance of the top prize |
|---|---|---|---|
| 1 | 97.00% | 25.0% | 1 in 4 |
| 2 | 96.92% | 5.8% | 1 in 17 |
| 3 | 97.17% | 1.2% | 1 in 82 |
| 4 | 96.84% | 4.2% | 1 in 435 |
| 5 | 96.02% | 8.9% | 1 in 2,611 |
| 6 | 96.97% | 2.6% | 1 in 18,278 |
| 7 | 97.25% | 5.2% | 1 in 155,363 |
| 8 | 97.30% | 8.9% | 1 in 1,708,993 |
| 9 | 97.72% | 13.8% | 1 in 27,343,888 |
| 10 | 98.97% | 48.5% | 1 in 847,660,528 |

### Decision rules
1. Lowest average cost: 10 picks. It returns 1.25 to 3 points more than the other counts and pays most often.
2. Simple even rhythm: 1 pick (3.88x one round in four).
3. A realistic shot at a large multiple: 3 picks (80x, 1 in 82) or 4 picks (250x, 1 in 435). Expect to lose long runs first.
4. Do not choose 7-10 picks for the 1000x: its chance is tiny.
5. Avoid 5 picks if value matters: it has the lowest return.

### Keep the numbers out of it
Birthdays, patterns, previous `draw` results and "overdue" numbers do not matter. Every set of n numbers has the same distribution of matches.

### Check the live tables
Use `byPicks[n].rtpPercent` to rank the counts again whenever tables change, and re-check the max win limit for the top multiplier.
