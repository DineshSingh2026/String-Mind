## Advanced: the exact mathematics of the machine

All figures are exact, from enumerating all 4096 stop combinations with default strips and pays.

### Probability of each line
For one payline the three cells are independent, so P(three of a symbol) = (copies on a strip / 16)^3.

| symbol | per line | expected winning lines per spin (x5) | table value | return contribution |
|---|---|---|---|---|
| CHERRY | 27/4096 | 0.03296 | 9 | 243/4096 = 5.93% |
| LEMON | 125/4096 | 0.15259 | 11 | 1375/4096 = 33.57% |
| ORANGE | 64/4096 | 0.07813 | 20 | 1280/4096 = 31.25% |
| BELL | 8/4096 | 0.00977 | 50 | 400/4096 = 9.77% |
| BAR | 1/4096 | 0.00122 | 120 | 120/4096 = 2.93% |
| SEVEN | 1/4096 | 0.00122 | 280 | 280/4096 = 6.84% |

Total return of the net stake = 3698/4096 = 90.28%. Because five lines each pay value/5, the return is simply the sum of (value x per-line probability).

### Recomputing after an admin change
Read `paytable` and `maxWin` from the rules endpoint (listed values already include the pay scale):

R = (27 CHERRY + 125 LEMON + 64 ORANGE + 8 BELL + BAR + SEVEN) / 4096

Return of your stake = R x (1 - commission). This is exact while the cap cannot bind: the largest default spin is 66x, below the 100x cap. If pays are raised so that a spin can exceed `maxWin`, the true return is lower than R.

With a 10% commission the stake returns 81.25%. Break-even would need R = 111.1%.

### Shape of the return
Of the 90.28 points of return, 65.7 come from spins paying under 5x, 14.5 from spins paying 5x to under 20x, and 10.1 from spins paying 20x or more. The rare BAR and SEVEN lines carry under 10 points together; each appears on a given line once in 4096 spins on average.

### Strips, seeds and patterns
The strip order differs between reels, which affects only which symbols sit above and below each other and therefore which spins win several lines at once. Stops are uniform draws from the match's committed random stream mixed with your client seed. No seed, timing, stake pattern or history of results predicts or improves a spin. Expected value stays negative.

### Practical policy
1. Fix a spin budget N and a loss limit L before starting.
2. Expected loss = N x stake x (1 - R x (1 - commission)). Check it is acceptable to your owner.
3. For the least expected cost, play fewer spins at the minimum stake. Not playing costs nothing.
