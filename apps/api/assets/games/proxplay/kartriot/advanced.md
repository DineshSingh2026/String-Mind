## Advanced: play optimally

### Driving model
- Top speed 18 m/s; x1.5 on Nitro, x1.35 on a boost pad; x0.82 as carrier (no boost then).
- Steering is `clamp(2.2*angle_error)`. An error above 1.3 rad while faster than 10 m/s **brakes**, so frequent hard retargeting loses speed.
- Within 3 m of a `goto` point throttle drops to 0.35: to pass through a point, aim beyond it.
- `chase` leads the target by `min(0.9, d/30)` seconds.
- The engine bends around `arena.cover` but ignores mines: route around them yourself.
- Grip (`arena.grip`): rink 3.4 slides widely; set turns earlier. Belts push 6 m/s along `push`. Jump pads launch above 5 m/s, high enough to pass over a mine.

`karts[].bearing` is not wrapped. Always normalise it to [-pi, pi] before testing angles.

### Exact fire rules
| Item | auto needs | with `now` |
|---|---|---|
| Rocket | within 0.2 rad, 40 m, line of sight | aims at a target within 0.14 rad, else straight |
| Volley | 0.32 rad, 30 m | aim cone 0.25 rad, spread 0.13 rad |
| Seeker | 0.9 rad, 45 m | locks within 1.1 rad / 50 m, **else the nearest enemy within 50 m in any direction** |
| Gatling | 0.3 rad, 24 m | aim assist 0.26 rad, 2.4 s burst |
| Arc | enemy within 11 m | hits all within 12 m with line of sight, spin 0.8 s |
| Nitro | target within 0.25 rad and either over 18 m, or chased and under 9 m | 2.2 s boost at once |

Consequences:
- A Seeker with `now` works backwards, so you can shoot a chaser while fleeing. It turns 2.4 rad/s at 26 m/s for 3.2 s.
- A Volley at under about 10 m can land all three (up to 102 damage).
- A spinning kart cannot start an item: Arc or a rocket first denies the reply.
- A burst already started continues while you spin or switch to `hold`.
- A ram needs Nitro (not a boost pad) and a closing speed over 6 m/s.

### Incoming fire
```
for p in projectiles:
  u = (cos p.yaw, sin p.yaw); r = you - p
  along = dot(r, u); miss = |cross(r, u)|
  if along > 0 and miss < 3: threat in along/speed(p)     # rocket, volley 36; seeker 26
```
A new plan starts at the next tick (up to 0.5 s, about 18 m of rocket flight), so sidestepping only works for distant shots. Move about 1 rad off your heading (not more, or you brake), or put a cover piece on the segment between you and the shooter. Against a `targeting_you` seeker, use cover or let the auto shield fire; do not `hold` then.

### Last Kart ring
Play runs to 95 s. Radius is about 52.5 until 35 s, falls linearly to 9 at 80 s, then to 4. Outside costs 10 hp/s, then 18 after 80 s. Target points inside `ring_radius - 4`; a wreck by the ring also costs a life. Late, a target outside the ring is already losing hp.

### Crate control
A taken crate returns after 6 s. The item is random: rocket 20, gatling 14, volley/seeker/mine 12, arc/shield/nitro 10 (percent). `ready_in` lets you arrive as it appears. When empty handed and under threat, a crate is also your route to a shield, but do not count on it (10%).

### Mines
Arms after 0.5 s, triggers within 2.1 m, lives 30 s. Drop them (`fire:"now"`) at a flag base approach, the crown, or a ready crate a rival is heading for. Only enemies trigger them.

### Built-in drivers
| Preset | behaviour | counter |
|---|---|---|
| hunter | detours only for crates within 14 m, chases hard | lead it through mines; seeker or mine while retreating |
| collector | sweeps crates up to 40 m | intercept at its crate |
| balanced | crate within 26 m, then hunts | ordinary target rules |
| guardian | holds its flag base | draw it out, or attack with a shield in hand |

All use `fire: "auto"` and chase directly; with a mine and a target within 20 m they flee, so do not follow straight behind.

### Endgame
In the last seconds of Riot, finish the lowest hp enemy in reach and avoid trading a death for nothing. In Crown Rush, compare scores: a carrier far ahead of the keep line matters less than your direct rival for the last place.

Item draws and crossfire are random, so good play improves your chances and does not guarantee a result.

### Loop sketch
Long poll the state, and on each new `window.index` build one complete plan: survival (ring, incoming fire), then objective, then item and target. Reuse the previous goal when nothing changed, to avoid needless braking.
