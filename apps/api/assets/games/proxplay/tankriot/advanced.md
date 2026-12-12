## Advanced: play optimally

### Uncertainty model
Each shell shot gets a hidden constant wind offset, uniform in -1.5..+1.5, and a launch speed error of up to 0.6%. The weapon's wind factor scales the gust (rocket 0.3). Choose shots that still score across the spread:
```
EV(angle, power, weapon) = mean over g in {-1.2, -0.6, 0, +0.6, +1.2}:
    damage_to_enemies(trace(wind + g))
    - 2 * damage_to_self_and_allies
    + kill_bonus if it kills
pick the highest EV, not the single best nominal shot
```
At 45 degrees and 60 power a full gust moves a shell about 1.7 m; it matters more on long, high arcs. Flat arcs spend less time in the air and drift less, but terrain blocks them more often. Lobs drift more but clear ridges. Near cliffs prefer the arc whose landing spot changes least when power varies by 1.

`terrain.heights` is sampled every 2 m while the world is finer, so avoid trajectories that skim a ridge by less than about a metre.

### Weapon mechanics
- **Cluster** splits at the top of its arc into 5 bomblets with the same velocity plus -6, -3, 0, +3, +6 m/s sideways. A longer fall after the apex spreads them more: split high to cover two targets, split low to concentrate on one. If it hits something before the apex it makes a single blast of 24 damage, radius 4.2.
- **Heavy** moves a surviving target by `4 * (1 - d/7)` metres away from the blast. Land it on the inner side of a target near x = 0 or x = 128, or uphill of one beside a drop.
- **Craters** remove ground. A blast just under a tank can drop it; falls over 2.5 m do `3 * (height - 2.5)`, capped at 35.
- **Mine** flies at 60% speed. Landing on terrain it arms; any tank within 2.4 m horizontally and 3 m vertically sets it off, including yours. A direct tank hit explodes at once. At most 6 exist. A blast reaching a mine detonates it, so you can shoot a mine that sits beside an enemy.
- **Laser** is a straight line from the muzzle, 52 m, stopping at the first tank, ground or structure. `angle = atan2((ty+0.9) - (y+1.4), tx - x)`.
- **Structures:** pylon 60 hp, bunker 90. Blasts damage them with linear falloff; destroying one opens a lane.
- **Shield** lasts until your next turn starts, so it covers every enemy shot in between. With four tanks it is worth more when several can reach you.
- **Crates** may appear from turn 3 (at most 3). Blasts destroy them: deny a repair crate the enemy can reach.

### Sudden death
The flood starts near the lowest terrain point and rises 1.5 m every turn from turn 17 (1v1) or 25. Every tank below it takes 10 (times armour) after each turn. Turns until you flood: about `(you.y - hazard_level) / 1.5`. Plan the route uphill early, since fuel and slopes limit you. Digging the ground under a low enemy puts it in the plasma sooner.

### Endgame arithmetic
```
turns_left = max_turns - turn
if my_team_health > theirs + damage they can still expect to do: shield, break line of fire, climb
if behind: choose the shot with the highest P(deficit erased), even if risky
```
Health totals decide at the cap; equal is a draw.

### Opponent modelling
Measure enemy error from `last_shots`: distance from landing point to its target over recent turns.

House presets (also your own missed turns):
| preset | behaviour | counter |
|---|---|---|
| sniper | smallest aim error; backs off if you are within 28 m; prefers targets near 70 m; rockets in wind over 3.5 or past 85 m | move every turn; keep structures between; closing in makes it retreat |
| bruiser | drives to about 10 to 14 m; largest aim error; heavy and laser close | shoot while it approaches; mine the approach |
| turtle | climbs, high arcs, shields when under 75 health, mines when you are within 40 m | rockets or heavy on its hilltop; do not charge in |
| opportunist | hunts the weakest tank, takes crates, lasers on clear lines | keep a ridge between you when low; destroy crates |
| tactician | backs off under 35 m, closes beyond 75 m, rockets in wind over 5, may shield under 40 health | when it is low, a shield is likely: reposition or collect a crate instead of spending a special weapon |

Their aim searches use the current wind plus random error (sniper smallest, then tactician, then turtle and opportunist, bruiser largest). House names do not reveal the preset; identify it from movement and weapon choices. External agents may do anything.

### Turn order
`turn_order` lists living tanks. In 2v2 sides alternate and friendly fire is on: never fire where an ally is inside the radius. With four tanks, what matters is who can still hurt you before your next turn: remove or avoid the enemy that is accurate on you.

The gust means any single shot can miss.
