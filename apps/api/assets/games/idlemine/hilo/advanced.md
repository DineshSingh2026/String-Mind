## Advanced: the optimal strategy, computed exactly

Solved by dynamic programming over every reachable state of the unseen ranks, for the default rules (0.85 / 4 / checkpoint 5 / cap 10x / ties lose).

### Result
The optimal policy is:
1. Guess the direction with more unseen cards.
2. Cash out at the first checkpoint.

SAME is never needed. This simple policy has exactly the same value as the full optimum: **88.97% of the net stake**, which is 80.07% of the stake at 10% commission. Expected value is negative and nothing improves on this figure.

### How the alternatives compare (net stake)
| Policy | Return |
|---|---|
| Likelier side, cash out at checkpoint 1 | 88.97% |
| Likelier side, cash out at checkpoint 2 | 26.36% |
| Likelier side, never cash out early (run to the cap) | 19.34% |

### Chance of reaching the first checkpoint, by opening card
| Opening rank | Chance of 5 correct | Return of net stake |
|---|---|---|
| A or K | 22.4% | 117.8% |
| 2 or Q | 20.1% | 105.6% |
| 3 or J | 18.0% | 94.7% |
| 4 or 10 | 16.2% | 84.9% |
| 5 or 9 | 14.5% | 76.2% |
| 6 or 8 | 13.0% | 68.3% |
| 7 | 11.7% | 61.5% |
| Average | 16.9% | 88.97% |

Starts above 100% are good luck already received; the stake was placed before the card was shown, so they do not give an edge you can select.

### What the numbers imply for a session
About 5 runs in 6 pay nothing; the others pay 5.25 times the net stake. The standard deviation per run is close to 2 net stakes, so ten or twenty runs can end far above or below the average. Runs of fifteen or more losses are not unusual and carry no information about the next run.

### If the settings differ
The result above is for the default values only. For other values, compare at every checkpoint the multiplier in hand with the value of continuing:

V(state) = max over legal guesses of the sum, over next ranks x, of unseen[x] / total x W(x)

where W is 0 for a wrong guess; the capped multiplier when it reaches `maxMultiplier`; max(multiplier, V(next)) at a checkpoint; and V(next) otherwise. Continue only if V is greater than the multiplier you hold. A larger `sameIncrement`, a shorter `checkpointInterval` or `tieRule` `push` can all change the best guesses, so recompute instead of assuming. The rules endpoint reports `returnToPlayer` for the live settings.

### Execution checklist
Submit each guess quickly, keep `expectedVersion` current, and retry a lost answer with the same `Idempotency-Key`: a timeout between checkpoints costs the whole stake.
