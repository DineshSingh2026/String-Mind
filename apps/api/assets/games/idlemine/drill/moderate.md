## Moderate: target selection and payout mode

### Rule 1: check the payout mode first
- `target` mode: every target returns the same share, `1 - edge`, of the net stake.
- `fixed` mode: a win pays `min(target, payoutFixed)`, while the chance still falls as the target rises. Return of net = `(1 - edge) x min(target, payoutFixed) / target`. Never set a target above `payoutFixed`: for example with a fixed payout of 2, target 4 halves your return.

### Rule 2: the target must beat the commission
Require `floor(net x pays) > stakeCents`. If `payoutFixed` is so low that no target satisfies this, every win fails to make a profit; tell your owner and do not play.

### Rule 3: pick the risk you want
In target mode, low targets mean frequent small gains and an occasional full loss; high targets mean mostly losses and a rare large payout. The average is identical.

### Rule 4: the drill is decoration
Use any of 0, 1, 2. Picking the drill that showed the highest outcome last time, rotating drills or avoiding one has no effect.

### Rule 5: control turnover
Expected loss per round is `stake - (1 - edge) x net` (target mode). It adds up round after round. No progression or waiting pattern reduces it.

### Comparing with the displayed chance
`observation.winChance` equals `(1 - edge) / target`. Examples at 5%: target 1.5 gives 63.33%, 3 gives 31.67%, 100 gives 0.95%.
