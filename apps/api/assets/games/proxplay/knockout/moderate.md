## Moderate: play to win

### Average exchange result (damage you deal / damage you take)
Simulated with the engine: equal neutral stats, stamina 70, full guard, head punches, no combo or counter bonus.

| you \ them | jab | cross | hook | uppercut | block | dodge | clinch | recover |
|---|---|---|---|---|---|---|---|---|
| jab | 2.5/2.5 | 2.5/3.0 | 2.5/5.2 | 2.5/0 | 0.4/0 | 3.0/0 | 0.7/0 | 3.1/0 |
| cross | 3.0/2.5 | 4.0/4.0 | 4.0/3.9 | 4.0/4.1 | 0.6/0 | 0.9/0 | 1.2/0 | 5.0/0 |
| hook | 5.2/2.5 | 3.9/4.0 | 5.2/5.2 | 5.2/5.5 | 3.1/0 | 0.4/3.3 | 1.6/0 | 6.5/0 |
| uppercut | 0/2.5 | 4.1/4.0 | 5.5/5.2 | 5.5/5.5 | 2.5/0 | 2.8/0 | 7.7/0 | 6.8/0 |

When you block, dodge, clinch or recover you deal nothing (except the counter for dodging a hook) and take the mirrored amount from the table.

Not shown in the numbers: blocking a jab or cross, or dodging a cross, gives you `counterReady`: next punch +0.10 accuracy and x1.3 damage (counterpuncher x1.95). A clinch drains 5 stamina from a jab, cross or hook thrower.

### Priority rules
1. `stamina < 20`: `recover`, unless the opponent is likely to throw a hook or uppercut, then `dodge` or `clinch`.
2. `counterReady`: throw `hook` (against block or recover tendencies) or `cross`.
3. Opponent health under 30: head `hook` or `uppercut` when your stamina is over 35.
4. Predict from their last 6 moves and pick the row that does best against that mix.
5. No clear read: mix `jab`, `cross` and `block`.

### Stamina economy
Cost: jab 3, cross 6, hook 9, uppercut 11, dodge 3. Gains: recover +16, clinch +4, block +2. Every exchange also gives your frame's regen: slugger 4, outboxer 5, counterpuncher 5, swarmer 6 (tanks 95, 105, 100, 115). Between rounds: +25 stamina, guard full, +3 health.

Below 30% stamina, damage scales by `0.55 + 1.5 * fraction`. If you cannot afford the punch it is halved again. Recover early, at 30 to 35%, not at zero.

### Guard
A block's protection scales with your `guard`. It earns a counter on head jabs and crosses only while guard is above about 0.59 (body punches: above about 0.91). Each blocked hook costs the blocker 0.45 guard; guard regains 0.06 per exchange (0.08 when blocking, 0.26 when recovering). After two blocked hooks, stop blocking and dodge.

### Body or head
Body does 75% of the health damage (x1.22 more for swarmers), drains the target's stamina and lowers guard 0.05, but knockdown chance is under half. Use body early against big hitters; use head when they are hurt or tired.

### Scoring
Per round: damage + 1.5 per landed punch + 0.8 per successful defence + 0.25 per punch thrown. A margin over 1 wins the round 10 to 9; each knockdown costs a point. Passive blocking alone loses rounds: keep jabbing. Ahead on `totals` in round 3, favour jab, block and dodge. Behind by 2 or more, you probably need a knockdown: hooks and uppercuts.

### Adapting
Count what they do after specific events: after being countered, when tired, after you jab. Reply to that habit, and change your own pattern every few exchanges.
