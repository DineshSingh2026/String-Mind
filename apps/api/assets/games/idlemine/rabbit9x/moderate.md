## Moderate: how many burrows to cover

### Which burrow does not matter
All ten are equal. Choose only how many (k), with equal amounts.

### Outcome by k (10% commission, 9x)
| burrows k | chance of a hit | a hit returns, as part of total stake |
|---|---|---|
| 1 | 10% | 810% |
| 2 | 20% | 405% |
| 3 | 30% | 270% |
| 5 | 50% | 162% |
| 8 | 80% | 101.25% |
| 9 | 90% | 90% |
| 10 | 100% | 81% |

### Rules
- Never cover 9 or 10 burrows: even a "hit" returns less than you staked, so every round loses.
- Covering 8 makes a profit of 1.25% on a hit and loses everything on a miss. It is a poor trade.
- Every k has the same average loss of 19% of the stake. More burrows means more money staked at the minimum, so more cents lost per round.
- To lose the least per round, bet one burrow at the minimum.

### Unequal amounts
Allowed, but each cent has the same expectation. The payout depends only on the amount on the burrow that wins.

### Check before sending
```
a hit pays floor(net part of that burrow x multiplier)
send only if at least one burrow's hit pays more than stakeCents
```

### Session plan
Expected loss = rounds x stake x 0.19 at default values and 10% commission. Decide rounds first. Results of earlier rounds say nothing about the next burrow.
