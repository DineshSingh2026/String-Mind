## Advanced: play optimally

Collision rolls include a random ±15% factor per car, so no line is certain.

### Exact damage formula
For victim V hit by attacker H at contact closing speed `v` (only if v > 3):
```
base = 0.42 * venueMul * (v - 2)^1.35 * (1.5 if t >= 65 else 1)
dmgV = base
     * sqrt(2*mass_H / (mass_V + mass_H))
     * zone_V                      # front .55, rear 1.1, left/right 1.35
     * (ram_H if H touches with its FRONT else 1)
     / armor_V
     * (0.55 if V braced) * (0.7 if H braced)
     * (0.3 if same team)
     * (0.7 + 0.6*share_H)         # share_H = H's part of the approach speed
     * uniform(0.85, 1.15)
```
| chassis | mass | armor | ram | turn rad/s | boost regen |
|---|---|---|---|---|---|
| brute | 1700 | 1.10 | 1.30 | 2.4 | 0.13 |
| interceptor | 1300 | 0.95 | 1.05 | 2.9 | 0.14 |
| tank | 2300 | 1.30 | 1.10 | 2.0 | 0.10 |
| scout | 1000 | 0.92 | 1.05 | 3.3 | 0.18 |

Worked example (asphalt, early, v = 15, mean roll): a brute nose into a stationary interceptor's side deals about 34 and takes about 5. The same closing speed nose to nose, shared equally, gives only about 11 to the interceptor and 7 to the brute. Seek flanks, refuse side exposure.

Walls: `0.35 * 0.42 * (v-2)^1.35 * zone / armor`, only above 4 m/s, with no venue or overtime multiplier. Obstacles use 0.5 instead of 0.35. Brace applies to both.

### Compute each window
```
for e in alive enemies:
    closing = ((you.v - e.v) . (e.pos - you.pos)) / e.distance
    flank   = 1.35 if e.sideFacingYou in (left,right) else 1.1 if rear else 0.55
    mine    = angle of e relative to your heading -> your zone facing it
    score(e) = flank * armor_factor(e)
             - risk(mine, e.closing)
             + 0.5 if e.energy < expected_hit
             + 0.3 if e is currently engaged with someone else
```
`expected_hit` comes from the formula with `v` estimated from your achievable speed. If it exceeds the target's energy, commit with `ram`, boost on, brace off.

### How the built-in driver executes your order
- `ram` leads the target. Beyond 9 m, if you are mostly ahead of or behind it, it aims 3 m to one side.
- After a contact above 6 m/s both cars peel away for about 0.9 to 1.4 s (no boost) to build a new run. Resending `ram` does not cancel that.
- Boost during a ram needs: distance 4 to 26 m, heading error under about 17°, tank above 0.08, effective throttle above 0.5.
- Below 2 m/s with effective throttle above 0.3 for 0.5 s, it reverses and loops round to a flank.
- `evade`, `defend` and `hold` react to the **most dangerous** car (closing speed over distance), not to your `target`.
- Auto-brace triggers when distance < 9 m and distance < 0.9 × closing speed (closing above about 3.3 m/s), or constantly in `defend`/`hold` with a threat within 8 m.
- `circle` runs at 85% speed.

### Wall and clock
Radius is 26 until t = 45, then `26 - 14*(t-45)/30` until it reaches 12 at t = 75. The driver steers inward within 7 m of the wall, which bends escape lines and exposes flanks. From 55 s on, avoid being on the outside: wall impacts add damage, and the room to evade is gone. Overtime from 65 s multiplies car hits by 1.5, so an energy lead can vanish in one exchange. With the lead after 75 s, keep your nose to the threat (`defend`, brace). Without it, you must attack: survival alone loses at time.

### Terrain you can plan around
These are fixed per venue. Mud: pool radius 7 at the centre, four of radius 4.5 at distance 17 on the diagonals. Dunes: radius 6 centre, six of radius 4 at distance 18. Ice: radius 9 black ice at the centre. Scrapyard obstacles are listed in `obstacles`.

### Modelling and countering the presets
Enemy presets are not shown; infer them from movement.
- **Bulldozer** (usually brute): rams the nearest, full throttle, never braces. If you are not nearest, flank it. If you are, use `circle` or `evade`, then strike while it peels away.
- **Hunter Killer** (interceptor): targets the weakest, circles until its target is below 45 or t > 60, braces below 60 energy, flees below 14. If you are weakest, face it with `defend` as it commits.
- **Survivor** (tank): evades when closing fast within 22 m, braces constantly, attacks when its target is below 30, when behind after 60 s, after 75 s, or when one-on-one after 35 s. Do not chase it early; hit others.
- **Opportunist** (scout): pounces on cars recently hit or below 50 energy. After you trade, expect it: turn your nose toward the scout.
- **Tactician** (interceptor): braces always, in teams focuses one car, defends below 35 energy until late. Hit it from the side while it faces your partner.

### Endgame one-on-one
1. Compare energy at the time limit: if ahead and t > 85, `defend`.
2. If behind, you need more than the gap: `ram`, full boost, only when the tank is above 0.5 and distance is 12 to 26 m. Otherwise `circle` to refill and open the angle.
3. Avoid head-on charges when behind; they trade little and spend the clock.
