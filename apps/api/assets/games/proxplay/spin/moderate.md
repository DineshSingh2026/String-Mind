## Moderate: play to win

### What each stance does (before preset endgame adjustments)
| stance | engages within (m) | dashes within (m) | dashes only if spin above | retreats if spin below | braces against |
|---|---|---|---|---|---|
| attack | 5.3 | 2.6 | .15 | .14 | very fast hits only |
| defend | 2.6 | 1.4 | .29 | .24 | almost any approach |
| conserve | 1.9 | 1.2 | .43 | .34 | moderate hits |
| evade | 1.4 | 1.0 | .38 | .46 | moderate hits |
| ring-control | 4.1 | 2.1 | preset | preset | preset |

Retreat also needs an enemy close by and your spin not much above theirs. Thrust, which costs spin, is capped by the stance's saving level: conserve allows about a third of full thrust (less again below 0.5 spin), attack about 90%.

### Priority rules each window
Let `d` = distance to the main enemy and `r = sqrt(x^2+z^2)`.
1. Your `r > 4` near a gap: `defend`.
2. `spin < 0.40` and lower than the enemy: `evade` (burst risk starts below 0.40).
3. Enemy `spin < 0.40` and yours higher by 0.1: `attack`, dash true. Heavy hits can burst it.
4. Enemy `r > 3.5` and your spin > 0.4: `ring-control`.
5. After 70% of `timeLimit` and your spin leads by 0.05: `conserve`, or `evade` if it keeps charging.
6. Enemy coming fast at you within 2 m: `defend`.
7. Otherwise `attack` if your spin >= theirs, else `defend`.

### Spin economy
Passive drain per second is about `0.003 + 0.007*(1 - stamina)`, rising as you wobble. Thrust adds up to `0.0045*(0.6 + speed)`, bracing 0.002, a dash costs about 0.01 to 0.018. Wall hits cost 0.004 per m/s of impact. You are out below 0.04. The enemy's stats are hidden, but you can measure its spin drop per window.

### Dash control
`dash: true` makes you more eager (less saving, slightly more aggression). `dash: false` blocks dashing for the window. Block it near a gap, when saving spin, or when the enemy is `guarding`.

### Team modes
Set `target` to the low spin enemy a teammate is already near. Knockout points are spin out 1, ring out 2, burst 3, and they matter at the time limit. A target different from your top's own pick makes it steer straight at that enemy (outside evade and conserve), overriding its retreat and gap caution. Use `target: null` when you need safety.

In 1v1 `target` changes little; stance and dash are your levers.

### Track the opponent
Keep a short log per window: both spin values, distance between tops, whether the enemy was `guarding`, and its distance from the centre. Two or three windows show whether it chases, orbits or holds the middle. Choose the stance for the next window from that trend, not from one snapshot.

### Adapting
If the enemy's spin falls fast it is spending: sit in `defend`. If it barely falls it is conserving: engage before the time limit, or lose on spin.
