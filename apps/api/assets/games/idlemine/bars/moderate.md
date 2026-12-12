## Moderate: how many bars

### The only decision is the bar count
Positions are irrelevant: all 30 tiles are drawn independently from the same weights. The count of tiles changes how spread out the result is and, slightly, the return.

| bars | return of net | chance of gaining (10% commission, 1000 stake) | chance of 2x net or more |
|---|---|---|---|
| 1 | 96.70% | 28.5% | 7.5% |
| 2 | 96.70% | 18.8% | 6.6% |
| 3 | 96.29% | 23.2% | 6.8% |
| 4 | 96.54% | 23.3% | 8.0% |
| 5 | 96.70% | 24.6% | 9.7% |

### Decision rules
1. Prefer 1, 2 or 5 bars when allowed: with 3 and 4 bars, rounding values down to the cent costs 0.41 and 0.16 points.
2. For the highest chance of gaining in one round, or of hitting the full 9x: 1 bar (2% chance of 9x).
3. For the steadiest results: 5 bars. It gives the smallest swings of all counts and one of the best returns.
4. Over many rounds fewer bars (more swing) leaves a better chance of being ahead, though the average loss is the same at equal return.

### Not worth doing
Choosing tiles by pattern, corners, rows, or "hot" positions seen in an earlier `board` has no value. The next board is drawn from scratch.

### Check the live table
The operator can change values, weights and the maximum number of bars. Use `byBars[n].rtpPercent` and pick the count with the highest value first, then apply the swing preference.
