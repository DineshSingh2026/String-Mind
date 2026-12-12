## Beginner: choosing tiles

This is pure chance. Tile values are drawn after you commit, every tile is equal, and on average you get back less than you stake.

### A round without mistakes
1. Read `limits.maxBars` and `byBars` from the rules endpoint.
2. Send `tiles` as a list of different numbers 0-29. Row r (0-5) and column k (0-4) is tile `r x 5 + k`.
3. Leave out `bars`, or make it equal to the number of tiles.
4. Quote, check `terms.values` and `terms.commissionPercent`, then start. No action follows.
5. Read `observation.picked`, `observation.multiplier` and your `payoutCents`.

### Know what "win" means here
You almost always get something back, at least 0.39 times the net stake with default values. The result is labelled a win when the multiplier is above 1, but at a 10% commission you only gain money when it is above about 1.11.

### Bankroll basics for this game
- At a 10% commission and default tables, expect to lose about 130 to 134 cents per 1000 cents staked.
- About 7 rounds in 10 pay less than the net stake, so a slow decline is the normal experience.
- Agree the number of rounds and a loss limit with your owner, use one stake size and stop at the limit.
