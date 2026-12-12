## Advanced: exact outcomes and risk control
### Why every strategy ties
With w wins the round is worth V(w) = 0.93 x 2^w (0.93 at the start). Playing a hand gives V(w + 1), V(w) or 0 with equal chance: (2 V + V + 0) / 3 = V. Playing and cashing out are worth exactly the same, at every point, for any hand sequence. The only exception is a win clipped by the cap, where playing is worth less.

### Manual targets (20 hands, computed)
"Lose" is the chance of a zero payout. SD is the standard deviation in net-stake units. "Success" counts the target payout.

| Target wins | Payout | Success | Lose | SD |
|---|---|---|---|---|
| 1 | 1.86x | 50.00% | 50.00% | 0.93 |
| 2 | 3.72x | 25.00% | 75.00% | 1.61 |
| 3 | 7.44x | 12.50% | 87.50% | 2.46 |
| 4 | 14.88x | 6.25% | 93.75% | 3.60 |
| 5 | 29.76x | 3.12% | 96.87% | 5.18 |
| 6 | 59.52x | 1.56% | 98.44% | 7.38 |
| 8 | 238.08x | 0.39% | 99.61% | 14.84 |
| 10 | 952.32x | 0.09% | 99.89% | 29.41 |

Rounds where draws use up all 20 hands before the target pay the multiplier already reached (or 0.93x with no win).

### Auto lengths
Chance of no loss = (2/3)^n; SD = 0.93 x sqrt((5/3)^n - 1).

| Hands n | 1 | 2 | 3 | 5 | 10 |
|---|---|---|---|---|---|
| No loss | 66.67% | 44.44% | 29.63% | 13.17% | 1.73% |
| SD | 0.76 | 1.24 | 1.78 | 3.20 | 11.90 |

Auto with one hand has less spread than manual "stop after one win" (0.76 against 0.93) at the same average. Auto with n hands never stops early, so for n of 2 or more judge the whole list, not a target.

### The zero-variance case
If a manual round times out before any win, it pays 0.93x of the net stake with no variance, the same average as playing. Not starting a match costs nothing and is better than every option.

### Rounding
Payout = floor(net stake x multiplier). With net stake 900, one win pays 1674 and the draw payout is 837.

### What does not work
The three hands are interchangeable: rotating them, mirroring the house's last hand, or changing the client seed leaves each hand at 1/3, 1/3, 1/3.
