## Advanced: play optimally

All hazards are periodic and in your observation. Compute arrival time, evaluate the hazard then, and choose lane and pace. Use `t` (game time) in every formula. Plans apply at the next tick, so predict from at least 1.5 s ahead.

```
t_arrive(dz) = t + delay_to_next_tick + dz / v        # v = 4.0 or 5.6, times frame speed
```

### Formulas and hit tests (runner radius 0.42)
- **Swing hammer:** `x = amplitude * sin(2*pi*t/period + phase_rad)`. Hit while `|z - z_h| <= head_half_depth + 0.42` and `|x_you - x| < head_half_width + 0.42`.
- **Gap laser:** gap centre `amplitude * sin(2*pi*t/period + phase_rad)`, width 3.2; safe if `|x_you - centre| <= 1.3`.
- **Pulse laser:** on while `frac(t/period + phase) < duty`.
- **Low laser:** always on; jump.
- **Spin hammer:** angle `a(t) = angle_now + omega*(t-now)`, arm points `(sin a, cos a)`, reach given, jumpable.
- **Belt:** `v = max_speed * clamp(2.5*sin(2*pi*t/period + phase_rad), -1, 1)`, added to your motion.
- **Gust:** on while `frac(t/period + phase) < duty`, 0.35 s ramps.
- **Tide:** flooded while `frac(t/period + phase) < duty`.
- **Bridge:** `roll = A*sin(2*pi*t/period + phase_rad)`. The slide acceleration is `14*sin(roll)` against about 7 m/s^2 of grip, so above roughly 0.5 rad you cannot hold your line. A shield removes both.

Wait versus go: if a clean crossing opens within 1 to 2 s, `careful` is right. In a railed laser section a zap cannot push you off the course; it costs a 0.8 s stun and some ground, so compare that with the expected hold.

### Conveyor lane choice
For each of the three lanes, integrate `4 + belt_speed(t')` over the panels ahead and take the fastest, using `lane` -0.8, 0, 0.8. Belts range up to about 3 m/s plus level scaling, so the lane choice can matter more than sprinting. `careful` ignores belts.

### Stamina budget
A full bar gives 10 s of sprint (about 56 m, saving about 4 s). Alternating sprint and go is sustainable at 37.5% sprint, averaging 4.6 m/s. `wait` refills fastest, so every forced hold at an obstacle is free recovery. Arrive at the final stretch with a full bar.

### Qualification control
Round ends the moment `quota` runners finish; at 115 s the rest are ranked by furthest progress. If you are well inside the quota, play `careful`: place within the quota brings no extra advance. If outside, count `spots_left`, compare `to_finish` with runners in `nearby`, then spend sprint and dashes. Round levels run hazards about 12% and 24% faster than round 1; recompute periods from the observation.

### Final arena
Rings drop at about 16, 31, 46, 60 and 74 s, leaving radius 10, 8, 6, 4, then 2.4. A second arm, turning the other way, joins between 40 and 48 s. Time cap 95 s: the runner nearest the centre wins.

Target: `x = lane*lim`, `z = depth*lim`, where `lim = safe - 1.1`, and `safe` is the next ring radius if it drops within 3.5 s.

Sweeper timing:
```
mine = atan2(x, z)
delta = ((mine - angle) * sign(omega)) mod 2pi
t_contact = delta / |omega|
cover = 2*asin(0.62/dist) / |omega|      # time the arm overlaps you
```
A jump keeps you above the 0.55 bar for about 0.44 s, so you need `cover < 0.44`: at omega 1.0 stay beyond about 2.9 m, at 1.5 beyond 2.0 m. Jump has a 1.3 s cooldown: when the two arms will arrive closer together than that, arm `shield` for the second. Near the end, once survival is likely, move toward the centre for the tiebreak but not onto it.

**Dash as a weapon:** it fires only at a rival within 3.2 m that lies close to your direction of travel, with a safe landing. Set `lane = rival.x/lim`, `depth = rival.z/lim`, ability `dash`. Prefer rivals outside you (nearer the edge). Anvil wins shoves, Bolt is knocked back further.

### Countering presets
- **Aggressive Sprinter:** dashes everything and never waits. Let it run ahead and be hit; keep clear of its dash line in the final.
- **Ability Saver:** keeps charges for the end: expect late dashes and shields, build a margin before the last 28% of the course.
- **Safe and Steady:** slow and reliable; you can beat it on clean sprint stretches.
- **Pattern Reader:** fast and accurate on hammers and lasers; do not fight it for the same lane.

### Falling floor and wind detail
Tiles are 2 m, five columns at x = -4, -2, 0, 2, 4. A touched tile drops after 0.75 s and returns 5.5 s later; the autopilot picks the column, so help it by keeping speed and avoiding columns that `gone` and `cracking` list ahead. In wind, grip falls with `gust_now` while the push is `force * gust_now`: enter a zone just as a gust ends and `next_toggle_in` shows the longest calm.
