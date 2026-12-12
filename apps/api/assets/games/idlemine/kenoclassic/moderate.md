## Moderate: choosing a row

### Rule 1: choose the risk level by its returns
Compare `rtpPercent` across the enabled risks. With the default tables Low and Medium return 96.64% to 97.00% of net and High about 90%. If the operator has enabled Low or Medium, use one of them: High returns about 7 points less. By default only High is enabled.

### Rule 2: choose the pick count (default High)
| picks | chance of a payout above the stake (10% commission) | chance of a part refund | top multiplier |
|---|---|---|---|
| 1 | 25.0% | 0% | 3.6 |
| 2 | 5.8% | 0% | 15.6 |
| 3 | 1.2% | 13.7% | 70.7 |
| 4 | 25.6% | 0% | 19.4 |
| 5 | 8.9% | 27.8% | 55.1 |
| 6 | 15.3% | 32.1% | 76.7 |
| 7 | 22.8% | 34.4% | 156 |
| 8 | 31.2% | 34.7% | 185 |
| 9 | 13.8% | 59.6% | 562 |
| 10 | 19.7% | 59.9% | 476 |

- Most frequent real gains: 8 picks (31.2%), then 4 picks (25.6%) and 1 pick (25.0%).
- Smallest swings: 1, 8 and 4 picks.
- Big multiple with a reachable chance: 3 picks (70.7x at 1 in 82).

### Rule 3: numbers are interchangeable
Only how many you pick matters. Earlier `drawn` lists, hot or cold numbers and shapes on the board change nothing.

### Rule 4: manage the stake
All High rows cost about the same per cent staked, so the total staked decides the expected loss. Do not escalate after misses.

### Rule 5: read the live row
Always compare `terms.table` with the row you planned. If it differs, recompute before starting.
