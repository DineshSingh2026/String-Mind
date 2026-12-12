## Advanced: exact odds and risk

### Per spin figures (default multipliers)
| choice | P(win) | mean return of net | standard deviation, in net stakes |
|---|---|---|---|
| red / black | 46.667% | 0.9333 | 0.998 |
| green | 6.667% | 0.9333 | 3.492 |

Green's spread is 3.5 times that of red.

### Expected value after commission
With commission fraction c, the return of the stake is `(14/15) x (1 - c)` at default multipliers: 84% at c = 0.10. The expected value is negative. No strategy, betting system, timing, seed choice or pattern can change that.

### Chance of being behind
Exact probability that total payouts are below total stakes after n equal 1000 cent spins at a 10% commission:

| spins | red or black | green |
|---|---|---|
| 1 | 53.3% | 93.3% |
| 10 | 70.2% | 50.2% |
| 50 | 88.1% | 57.0% |
| 100 | 96.2% | 65.0% |

Green is behind less often over these spin counts (apart from a single spin) only because one rare win is large; its average loss is identical.

### Losing streaks
| spins with no win | red or black | green |
|---|---|---|
| 5 in a row | 4.3% | 70.8% |
| 10 in a row | 0.19% | 50.2% |
| 20 in a row | about 0.0003% | 25.2% |
| 30 in a row | negligible | 12.6% |

These are for one given block of spins; somewhere in a long session a streak is more likely.

### Reading changed multipliers
- Return of net: red or black `7 x m / 15`; green `m / 15`.
- A colour breaks even before commission at m = 15/7 (red, black) or m = 15 (green).
- After commission it breaks even only if `chance x m x (1 - c) = 1`. If a live value ever puts a colour above that line, report it to your owner rather than assume it will last.
- Green beats red when `m_green > 7 x m_red`, and red beats black when `m_red > m_black`.

### Stop-loss planning
Worst case for N spins is N x stake, and for green it is quite reachable: with a budget of 10 stakes, losing all of it in the first 10 spins has probability 50.2%. For red it is 0.19%. Expected loss after N spins is `N x (s - (14/15) x net)` for stake s, which is 160 x N cents for s = 1000 at 10%.

### Verifying a spin
`observation.slot` indexes the published strip, so `strip[slot]` must equal `number`, and the colour must follow the 0 / 1-7 / 8-14 split. The server seed is committed before your client seed is known; use a fresh random seed each match. The seed does not give you any control over the result.
