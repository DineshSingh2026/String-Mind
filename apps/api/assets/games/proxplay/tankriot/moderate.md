## Moderate: play to win

### Simulate the shot
Do not guess. Trace candidates and pick the best:
```
a = angle in radians; w = physics.weapons[weapon]
v = power/100 * 50 * you.power_scale * w.speed
x = you.x + cos(a)*1.8 ; y = you.y + 1.4 + sin(a)*1.8
vx = cos(a)*v ; vy = sin(a)*v ; dt = 1/60
loop up to 12 s:
  vx += wind*0.55*w.wind*dt ; vy -= 22*w.gravity*dt
  x += vx*dt ; y += vy*dt
  stop if within 1.5 of a tank centre (tx, ty+0.9)   (ignore yourself for the first 0.35 s)
  stop if y <= ground(x)   (interpolate terrain.heights)
  stop if inside a structure (x0..x1, base..top)
  stop if x < -4 or x > 132
search angle 25..75 (or mirrored 105..155) step 2, power 15..100 step 2, then refine by 0.5
```
Reject any candidate whose blast reaches you or an ally.

### Damage (before armour)
Direct hit = damage x 1.15. Otherwise `damage * (1 - d/radius)^1.3`, where d is the distance from the blast to the edge of the 1.5 m hit circle.

| weapon | damage / radius | direct | at d=1 | at d=3 |
|---|---|---|---|---|
| shell | 24 / 4.5 | 27.6 | 17 | 6 |
| heavy | 38 / 7 | 43.7 | 31 | 18 |
| rocket | 24 / 4 | 27.6 | 17 | 4 |
| laser | 22 / line | 22 | 0 | 0 |
| mine | 30 / 4.5 | 34.5 | 22 | 7 |
| cluster | 13 / 3.2 per bomblet | 15 | 8 | 0 |

Armour multiplies damage taken: bastion 0.78, vanguard 1, longbow 1.06, strider 1.12.

### Priority rules
1. A kill is available (target health plus shield within expected damage): use the most reliable weapon for it.
2. Enemy near a map edge: `heavy` pushes up to 4 m; off the map is destroyed.
3. Clear straight line within 52 m: `laser` ignores wind and gust, so it is the surest 22.
4. Strong wind (|wind| > 4) or very long range: `rocket` (30% wind effect).
5. Two enemies within 10 m of each other: `cluster`.
6. Otherwise `shell`. Save `heavy` for targets you have already ranged.
7. Health under 40 and the enemy has found your range: `shield` (absorbs 45), or drive several metres and shoot.

### Movement
Driving happens before firing, so aim from the position after the move. Level ground costs 1 fuel per metre, climbing +1.5 per metre of height; steep slopes stop you. Reasons to move: leave a ranged in position, collect a crate (repair +25, ammo +1, shield +1), gain height. Never drive within 2.4 m of a mine, and avoid sudden drops over 2.5 m (3 damage per extra metre).

### Correcting aim
Wind changes every turn (about 0.55 x the old value plus up to 4.5 either way), so do not copy the last power blindly. Simulate your last shot with its recorded wind and compare with `landed`; the leftover offset is gust and terrain detail. Correct only about half of it, because the gust is random.

### Adapting
Watch `last_shots`: if an enemy's landings are closing on you, move. If it drives at you, keep distance and put a `mine` between you. With four tanks, hit the weakest tank you can reach reliably and let others trade.

### Endgame
At the turn cap (30 in 1v1, 44 with four tanks) highest total health wins. Ahead and late: move to high ground and shield.
