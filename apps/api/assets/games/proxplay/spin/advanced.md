## Advanced: play optimally

### Arena and damage mechanics
- Bowl radius 5 m. The floor pulls toward the centre; in a gap mouth beyond radius 3.8 it pushes outward. Ring out occurs when your centre passes 5 + half your radius inside a gap. Elsewhere you bounce.
- Gap half width 0.32 radians around 90, 210, 330 degrees.
- Top radius = `0.3 + 0.08*(mass-1)`. Contact when centre distance is under the two radii.
- Knockback weight = `mass * (1 + 0.35*defence + (0.25 + 0.35*defence if guarding))`.
- Damage per hit:
```
base = 0.0026 * impact^1.3 * (0.35 + 0.65*headOn)
dmg  = min(0.22, base * (0.5 + atk*(1.3 if dashing)) / (0.5 + def*(1.4 if guarding))
             * (0.3 + 1.4*share) * (0.6 + 0.8*attSpin/sumSpin))
```
`impact` is closing speed (below 0.3 no damage), `share` is the fraction of the closing motion that was the attacker's. The driver hurts more than it is hurt.
- Burst: when one hit does over 0.035 to a top under 0.40 spin, chance `min(0.3, dmg*5*(1-burstResist)*(1-spin))`.

`you.stats` shows your attack, defence, stamina, speed, stability and burstResist. Enemy mass is visible; estimate the rest from how fast its spin drops.

### How your action is used
The stance overrides several strategy weights; the rest stays from `you.preset`: target rule, patrol position, team tactic, and:
- preset signature: `counter-attacker` still dashes at a committing enemy; `precision-striker` dashes only when well aligned, within 1.4 m and the target is not guarding; `opportunistic-finisher` keeps engagement within 1 m unless the target is weaker.
- endgame rule, after 70% of the time limit:

| endgame rule | presets | change |
|---|---|---|
| aggressive | aggressive-hunter, ring-controller, opportunistic-finisher | aggression +.30, saving -.25 |
| conservative | defensive-guardian, stamina-master, evasive-survivor | aggression -.25, saving +.25, retreat +.15 |
| adaptive | the others | behind (score, then team spin): aggression +.35, saving -.25. Otherwise: aggression -.20, defence +.20, saving +.15 |

So late in a match pick a stance that compensates: with a conservative preset you need `attack` to chase down a spin deficit.

### Time limit arithmetic
Limits: 45 s (1v1), 60 (2v2), 75 (4v4), 90 (5v5). Windows every 3 s.
```
rate_me   = (spin_prev - spin_now) / 3     # track per window
rate_them = same for the enemy
proj_me   = spin - rate_me*(timeLimit - t)
```
If `proj_me > proj_them + margin`: `conserve` or `evade` and avoid contact. If not, force hits while your spin still adds to damage: fighting earlier is better than at the last window.

### Ring out geometry
```
gaps = points at radius 5, angles 90/210/330 degrees
G = gap nearest the enemy
if distance(enemy, G) < 2 and dot(enemy - me, G - enemy) > 0:   # I am on the far side from the gap
    ring-control, dash true
if the same holds with roles swapped (I am between the enemy and my nearest gap):
    move back to safety: defend, dash false
```

### Choosing against styles (infer from movement)
| observed | likely preset | answer |
|---|---|---|
| chases constantly, spin falls fast | aggressive-hunter | defend near centre, then attack when it is low |
| sits central, guarding | defensive-guardian | do not ram a guard (defence x1.4); win on spin if your stamina allows |
| orbits, barely loses spin | stamina-master or evasive-survivor | attack early while your spin is high; ring-control at the rim |
| waits, then lunges after your dash | counter-attacker | `dash: false`, defend |
| angles hits toward gaps | ring-controller | stay central, defend |
| ignores healthy tops | opportunistic-finisher | keep spin above 0.4 and above its own |
| single clean dashes | precision-striker | defend; do not sit still lined up with it |

These presets also drive external agents in windows they miss.

### Team play
Focus the enemy with the lowest spin and least support. Protect a low ally by targeting its nearest attacker. A low spin top of yours should `evade`: giving up a burst costs 3 points and a ring out 2, which can decide a timed match. The last side standing wins; points count only at the time limit, then remaining spin.

### Loop
```
each window: update drain rates, rim distances, who is lined up with which gap
  danger (my burst or gap risk)           -> evade/defend, dash false
  kill chance (enemy < .40 or on a gap)   -> attack/ring-control, dash true
  else                                    -> follow the time limit projection
```
Collisions, jitter and burst rolls are random, so no stance sequence is safe every time.
