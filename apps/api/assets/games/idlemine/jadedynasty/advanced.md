## Advanced: return decomposition and recalculation

Computed from the default reel strips: expected values exactly (enumeration per line, Markov chain for retriggers) with the cap ignored, cross-checked with 12,000,000 simulated rounds on the site's engine (89.38% +- 0.25%).

### Where the return comes from (multiple of net stake per round)
| part | value |
|---|---|
| paid spin lines | 50.54% |
| free spin lines (with Phoenix) | 33.64% |
| Koi Treasure | 5.25% |
| total, uncapped | 89.43% |

### Free spins
- Trigger on the paid spin: 3 scatters 1.369%, 4 scatters 0.092%, 5 or more 0.0024%.
- Average free spins once triggered, retriggers included: 5.29.
- Average line value of one free spin: 4.35x net stake, more than eight times a paid spin's 0.505x. Denser wilds, a different symbol mix and Phoenix multipliers cause this.
- Rounds with free spins average about 23x net stake (simulated).

### Koi Treasure
Triggers: 3 Koi 0.677%, 4 Koi 0.035%, 5 or more 0.0007%. One coin is worth 0.81x on average, so one collect round is worth about 0.25 x 0.81 x (15 - Koi count). The whole bonus averages about 7.4x net stake.

### Volatility (simulated)
Standard deviation about 4.4x net stake per round. Nothing: 73.4%. Above zero but under the net stake: 11.6%. More than the stake at 10% commission: 15.0%. The 200x cap is hit in about 0.002% of rounds, so it barely affects the return.

### Recompute after admin changes
Line and free-spin parts scale with the pay multiplier m: return is about (m / 4) x 84.18% + 5.25%. This holds only if features, free spin counts and retrigger settings are unchanged and the cap stays rare. If scatter counts, retrigger, wild expansion, Phoenix or Koi are changed, use the endpoint's `returnToPlayer` instead.

### Against the published figures
The guide's guard figure 92.05% is the upper end of a confidence interval from 60,000 rounds, above the 89.4% computed here. Judge your expected cost with about 89.4%: at 10% commission the stake returns about 80.5%, so expected loss is roughly 0.195 x total staked.

### Strategy
None exists inside the game. Stops, Phoenix draws and Koi coins come from the committed random stream with your seed. Expected value is negative at any stake, seed or schedule; only the total amount staked changes the expected loss.
