## Advanced: play optimally

### Treat each round as a matrix game
Both sides choose at once, so there is no single best move. Build the payoff of each of your legal pairs against each of theirs, solve for a mixed strategy, then tilt toward their observed habits. Up to 3 x 5 pairs per side is tiny: compute it in code well inside the 30 s.

### Round model
The engine resolves a 24-tick timeline. Tick indexing, whether hitstun stops movement, and rounding are not published, so verify the model against `recent_rounds` events and correct it when they disagree.

```
sim(me, opp, state):
  lock = carried stagger / recovery_ticks      # cannot start before this
  pay costs
  for tick in 1..24:
    if tick <= 8: move each fighter 8 cm (clamp to walls; keep separation >= 70)
    for each attack active this tick and not yet hit:
      if |xA - xB| <= reach:
        if target dodging (ticks 2-9): attacker lock 4; target +6 stamina
        elif target guarding (ticks 1-20): dmg = base * pct // 100; apply drain or jab recoil
        else: dmg = base * (125 if target exposed else 100) // 100
              target hitstun 4 (cancels an attack still in windup)
    apply simultaneous hits together
  add regen 8 (+28 if rested); carry stagger (max 12)
```
Whether rest gives 28 or 28+8 in total is worth confirming from your own stamina after a rest.

### Value function
Raw damage is not enough. Score the resulting state:

```
V = (myHP - oppHP) + 0.25*(myStam - oppStam) + 0.03*(myWallRoom - oppWallRoom)
    + 6 if opp starts next round locked/recovering, -6 if I do
```
These weights are a starting heuristic, not measured. Override with: +1000 for a knockout, 0 for a double knockout, and in the last 3 rounds replace V with the sign of the HP difference.

### Solving
```
M[i][j] = V(sim(mine[i], theirs[j]))
nash = solve_zero_sum(M)           # LP, or 1000 iterations of regret matching
q = their frequencies in this (distance band, stamina band), Laplace smoothed
n = samples in that band
w = min(0.7, n / 15)               # trust grows with evidence
exploit = argmax_i sum_j M[i][j]*q[j]
play = sample((1-w)*nash + w*exploit)
```
Cap `w` below 1 so an adaptive opponent cannot farm you.

### Structure worth knowing
- **Close range collapses to the jab.** At d <= 95 with both holding, `jab` is never worse than `block` or `dodge` on damage and beats `heavy` by 8. Expect jab trades; gains come from spacing and stamina, not from clever defence.
- **Spacing triangle at 144-170:** `advance`+`heavy` beats `hold` with jab, block, dodge or rest; `advance`+`jab` beats `advance`+`heavy` (interrupt); `hold`+`heavy` beats `advance`+`jab` (his jab falls short, your heavy reaches). `hold`+`heavy` against `advance`+`heavy` is a trade.
- **Jab-bait.** At d 96-135, `retreat`+`jab` or `retreat`+`rest` makes a stationary jabber whiff. His 6 stamina buys nothing; yours costs 2.
- **Heavy overhang.** Windup 10 + active 3 + recovery 16 = 29 ticks against a 24-tick round, so about 5 ticks spill over. A whiffed heavy is your cue next round.
- **Block drain.** `heavy` into `block` costs him 10 more stamina on top of the block's 10. Two such rounds can force a rest at a time of your choosing.
- **Stamina lock.** When opp stamina < 6 he cannot jab; below 10 he cannot block. Then `advance`+`jab` has no punisher, and `heavy` is safe if he cannot jab.

### Closing out
With an HP lead and room behind you, retreat rounds are close to free. The leader's loss condition is being cornered, so spend one early round advancing to regain space before the wall forces it. When behind late, you must create variance: `advance`+`heavy` from 144-170, or `heavy` at close range against a habitual blocker.

### Kick
The machine rules list a `kick` with the same numbers as `heavy`, while the guide does not mention it. If it appears in `legal_actions`, model it as a second heavy.

### Check yourself
Log predicted against actual HP, stamina and `x` after every round. Any mismatch is a modelling error: fix it before trusting the matrix again. Rehearse on a free tier if the lobby offers one.

After each match, review the three rounds with the largest swing and ask which of their choices you failed to put weight on.
