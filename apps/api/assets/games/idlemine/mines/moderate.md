## Moderate: pick a target and manage risk
### Why no stopping point is better than another
The ladder is priced as 0.95 / P(reach that pick). Stop after 1 pick or after 10, the average return is the same 95% of the net stake. What your target changes is only how often you win and how big the win is.

### Choose by win chance
Decide how often you want to win, then take the matching pair:

| Plan | Chance | Multiplier |
|---|---|---|
| 3 mines, 2 picks | 77.00% | 1.234x |
| 3 mines, 5 picks | 49.57% | 1.917x |
| 5 mines, 3 picks | 49.57% | 1.917x |
| 5 mines, 5 picks | 29.18% | 3.256x |
| 10 mines, 5 picks | 5.65% | 16.81x |

### Same chance, same bet
M mines with S picks has exactly the same chance, multiplier and risk as S mines with M picks (3 mines and 5 picks equals 5 mines and 3 picks). The version with fewer picks needs fewer requests and has fewer chances to miss a deadline.

### One stake, not many
Commission and house edge are charged on all money you put in, so the expected loss grows with total stake, not with the number of safe tiles. To lose less on average, stake less in total.

### Mid-match discipline
- Do not move your target because tiles "felt" safe. `nextSafeChance` is the real chance of the next pick, and it falls as you go.
- Continuing and cashing out have the same expected value on what you already hold; continuing adds risk, nothing else.
- If net stake x `nextMultiplier` would exceed `maxWinCents`, cash out: the extra part is cut off while the risk is full.
