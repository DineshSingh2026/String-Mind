## Advanced: line share times multiplier, computed

Computed from the default tables: all 27,000 reel stops enumerated, and the full multiplier-phase distribution (pool, NUDGE grab sums, five Gift effects) calculated numerically. Simulations of 3,000,000 spins per mode with the site's engine agree within sampling error.

### Two independent parts
The payout is line share x multiplier. The reels give:
- winning grid: 6120 / 27000 = 22.67%
- winning grid containing a NUDGE WILD: 4.11% of spins
- expected line share per spin: 0.11311, split 0.08521 without and 0.02790 with a NUDGE WILD

### Expected multiplier on a winning grid
| mode | no NUDGE WILD | with NUDGE WILD |
|---|---|---|
| Normal | 4.93x | 19.32x |
| Extra 1 | 7.48x | 29.21x |
| Extra 2 | 23.25x | 208.82x |

Return = (0.08521 x first + 0.02790 x second) / factor.

| mode | exact return of net stake | platform figure |
|---|---|---|
| Normal | 95.93% | 96.8% |
| Extra 1 | 96.81% | 97.5% |
| Extra 2 | 97.55% | 97.7% |

The platform figures are simulation-based; plan with the exact ones. Return of stake = that x (1 - commission).

NUDGE WILD grids are under one winning spin in five, yet with their larger multiplier they supply more than half of the Normal return (0.0279 x 19.32 = 0.539 of 0.959).

### Pay scale
Line units are multiplied by the pay scale and rounded to 0.01, so the return scales almost in proportion (default 1; admin range 0.1 to 2). A scale above about 1.04 would put Normal Bet above 100% of net stake, still before commission; recompute rather than assume.

### The tail
Share of the return coming from results of 100x net stake or more: Normal 26.6%, Extra 1 21.2%, Extra 2 15.9%. A short session usually sees none of it, so it will typically return less than the table. Results of 1000x or more happen about once in 40,000 Normal spins.

### The cap
25,000x the net base bet equals a NUDGE of 50 grabs all at 500x with a line share of 1, so it has no measurable effect on Normal or Extra 1 and costs Extra 2 under 0.03 points (included above). The absolute limit `terms.maxWinCents` can matter only for extreme results.

### Strategy
Pick the mode by the variance you accept, keep the wager small, fix the number of spins. No seed, timing or pattern influences any draw. Expected value is negative in all modes at default settings.
