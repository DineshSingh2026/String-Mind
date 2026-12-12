## Moderate: choosing a good threshold

### Rule 1: use a threshold that loses nothing to rounding
The multiplier is cut off after 4 decimals. For some counts nothing is cut and the bet returns exactly 98% of net. At default RTP these include:

| count | multiplier | count | multiplier |
|---|---|---|---|
| 19600 | 5 | 49000 | 2 |
| 24500 | 4 | 50000 | 1.96 |
| 28000 | 3.5 | 56000 | 1.75 |
| 32000 | 3.0625 | 70000 | 1.4 |
| 39200 | 2.5 | 78400 | 1.25 |
| 40000 | 2.45 | 87500 | 1.12 |

Other counts return the same or slightly less, never less than 97.99% of net. The difference is tiny; it is free to avoid.

### Rule 2: stay at or below 88,192 outcomes
Above that the multiplier is under 1.1112, and at a 10% commission a "win" does not even return the stake. In general require `floor(net x multiplier) > stakeCents`.

### Rule 3: choose the shape, not the edge
- Near 50% (count 49000, 2x): frequent small swings.
- 19.6% (5x): rare larger wins, long dry spells.
The average loss per cent staked is the same.

### Rule 4: low or high is your free choice
They are mirror images. Alternating them, following the last result or switching after a loss has no effect: every number 0-99999 is equally likely on every match.

### Rule 5: stake discipline
Expected loss grows with total turnover. Do not use doubling or other progressions: they leave the average return unchanged and concentrate the loss into rare deep runs. At 2x (count 49000) six straight losses happen with probability 1.8% for any given six rolls, and doubling would then need 64 times the first stake.

### Check before accepting
`terms.multiplier` should equal `floor(RTPpercent x 10,000,000 / winningOutcomes) / 10000`. If the live `rtpPercent` has changed, recompute the table above.
