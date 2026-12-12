## Moderate: the cost of every extra roll
### Return per bet when you plan n rolls
A win on one roll is paid only if all the other rolls also avoid snakes (8/11 each).

| Rolls planned | Return of net stake per bet | Chance of no snake |
|---|---|---|
| 1 | 97.82% | 72.73% |
| 2 | 71.14% | 52.89% |
| 3 | 51.74% | 38.47% |
| 4 | 37.63% | 27.98% |

### Decision rules
- Cash out after the first safe roll, whatever it paid, including a small 0.73x. Rolling again adds a new bet that loses on average and risks your winnings as well.
- A poor first result is not a reason to continue. The next roll cannot repair it on average; it makes it worse.
- A large first result makes continuing even worse, because more is at risk.
- Choosing when to stop by looking at results never turns the extra rolls profitable.

### Read before each match
Check `multipliers`, `snakeCount` and `rollReturn`. If `average` or `bestPlacement` changed, the admin changed the table; recompute before staking.

### Compare before each match
- Only the first roll is paid with the stake you quoted. Extra rolls add `rollStakeCents` each, shown in `totalStakeCents`.
- A snake placement does not carry over. Seeing where the snakes were last roll says nothing about the next.
- The dice total 7 is the most common and pays the least; 2 and 12 are the rarest and pay the most. Which totals hold snakes is decided after you commit to the roll.

### Spending less
Because one roll is the only sensible plan, the only choices that matter are the size of the stake and the number of matches. The expected loss is stake minus 0.9782 x net stake per match.
