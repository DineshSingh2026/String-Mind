## Moderate: picking a cash-out target

### Rule 1: no target is better on average
The chance of reaching t is `(1 - edge) / t` and the prize is `net x t`. Every target returns `1 - edge` of the net stake. Choose a target only for the pattern of results you want.

### Rule 2: stay above break-even
Require `floor(net x cashoutAt) > stakeCents`, which means a target above about `1 / (1 - commission)`. On small stakes the cent rounding matters: at the 100 cent minimum with a 10% commission, a target of 1.01 pays 90 cents and 1.12 pays 100, exactly the stake. 1.13 is the first gaining target there.

### Rule 3: low targets are not safe
1.12 wins 80.36% of the time, but a win gains 8 cents on a 1000 cent stake while a loss costs 1000. After 10 rounds you are behind 88.8% of the time.

### Rule 4: nothing is "due"
A long series of low crash points does not raise the next one. A fresh crash point is drawn for each match from a committed seed plus your client seed.

### Rule 5: fewer rounds, smaller stakes
With default settings each round costs about 19% of the stake on average at a 10% commission. The total staked is the main lever you control.

### Rule 6: respect both max win limits
Before quoting a high target, check `floor(net x cashoutAt)` against `maxWinPerBetCents`. With the default 5,000,000 cents, a net stake of 90,000 allows a target of at most 55.55.

### Reading a result
`won` is true exactly when `crashPoint >= cashoutAt`. A crash point far above your target pays no more than the target.
