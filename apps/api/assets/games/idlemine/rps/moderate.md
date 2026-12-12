## Moderate: set a win target
### Draws do not count
Ignore draws and each decisive hand is a coin flip. Reaching k wins before a loss happens about 1 time in 2^k, and the ladder doubles with each win, so every target is worth the same 93% on average.

| Target wins | Success | Pays (x net stake) |
|---|---|---|
| 1 | 50% | 1.86x |
| 2 | 25% | 3.72x |
| 3 | 12.5% | 7.44x |
| 5 | 3.12% | 29.76x |

(Figures are for a manual round with 20 hands; running out of hands through draws is rare at low targets.)

### Choosing
- Steadiest manual plan: cash out after the first win. At a 10% commission that returns about 1.67x your stake half the time and nothing the other half.
- Higher targets suit only a stake you are ready to lose most of the time.

### Auto play uses
Auto settles in one request, which removes deadline risk. One listed hand has three results: 1.86x on a win, 0.93x on a draw, 0 on a loss. Long auto lists are very high-risk: the chance of no loss in n hands is (2/3)^n, which is 13.2% for 5 hands and 1.7% for 10.

### Near the cap
If `netStakeCents` x `nextMultiplier` is above `maxWinCents`, cash out. A win would be clipped while a loss still takes everything.
