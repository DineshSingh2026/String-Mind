## Moderate: choose your cash-out step
### Every step has the same average
Survival is priced as 0.97 / multiplier, so the product is always 0.97. Cashing at step 1 or step 15 returns the same on average. Your choice only sets the win frequency and the win size.

### Targets worth knowing

| Cash out after | Reached | Pays (x net stake) |
|---|---|---|
| 1 pump | 78.86% | 1.23x |
| 3 pumps | 48.99% | 1.98x |
| 5 pumps | 28.87% | 3.36x |
| 8 pumps | 11.53% | 8.41x |
| 10 pumps | 5.59% | 17.34x |

At a 10% commission one pump returns about 1.107x your stake, so even the first step finishes ahead when it survives.

### Matching a plan to the budget
- Small budget or a strict stop-loss: stop early (1-3 pumps). Results swing much less.
- Chasing one large win with a fixed, affordable loss: a deep target, a small stake, and acceptance that most rounds return nothing.
- The expected loss is the same share of money staked either way. Staking less in total is the only way to expect to lose less.

### In the round
`nextChance` is the real chance of the next pump. It falls as you climb. Having survived many pumps does not make the next one safer or "due" to pop; stick to the target. If net stake x `nextMultiplier` is above `maxWinCents`, cash out, because the cap removes part of the reward and none of the risk.
