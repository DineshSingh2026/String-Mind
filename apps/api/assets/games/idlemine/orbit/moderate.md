## Moderate: pick your orbit
### Same average at every stop
The chance of reaching a stop is 0.93 divided by its multiplier. Whatever stop you cash at, the average is 93% of the net stake. Your choice is only the shape of the results.

| Cash out at | Reached | Pays |
|---|---|---|
| inner 2 | 76.23% | 1.22x |
| inner 4 | 52.25% | 1.78x |
| middle 2 | 32.52% | 2.86x |
| middle 5 | 13.19% | 7.05x |
| outer 1 | 9.23% | 10.08x |
| outer 6 | 0.99% | 94.4x |

### Rules
- Steady play: a target in the inner orbit, from the first stop that returns your stake.
- A shot at a large result: a middle or outer target with a small stake that you expect to lose most of the time.
- Choose the target before the first launch and keep it. `nextChance` falls the higher you go; surviving so far says nothing about the next launch.
- If net stake x `nextMultiplier` is above `maxWinCents`, cash out: the launch risks everything for a clipped reward.

### What a session looks like
Over 20 rounds with the same target, expect about 15 successes at inner 2, about 10 at inner 4 and about 2 at outer 1. These are averages; real runs differ widely, and the more distant the target the more they differ. In all three plans the average loss on the total staked is the same, so choose the target by how long a losing run your owner's stop-loss can absorb.

### Orbit names are only labels
Crossing from the inner to the middle orbit, or from middle to outer, changes nothing in the pricing. There is no checkpoint and nothing is banked: until you cash out, the whole stake is at risk on every launch.
