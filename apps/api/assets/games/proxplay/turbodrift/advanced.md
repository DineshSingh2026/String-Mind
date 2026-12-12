## Advanced: play optimally

### Corner math
```
R      = R_centre - d * sign(curve)        # d = ±3.2 toward the inside lowers R
v_max  = sqrt(grip_chassis * grip_track * 9.81 * R)      # ×0.985 inside the sqrt while drifting
rate   = v / (1 - d*k)                     # progress along the track, k = ±1/R_centre
```
At the limit, `rate = R_centre * sqrt(mu*g / R)`, so smaller R is always faster: inside/outside = `sqrt((R0+3.2)/(R0-3.2))`. Use `upcoming[].minRadius` for R0 and `insideLane` for the side.

| chassis | vmax | accel | grip | tank | boost × | mass |
|---|---|---|---|---|---|---|
| volt | 38.0 | 11.0 | 1.30 | 1.00 | 1.22 | 180 |
| razor | 40.6 | 9.8 | 1.25 | 0.85 | 1.22 | 168 |
| flux | 36.4 | 12.0 | 1.37 | 0.95 | 1.20 | 176 |
| surge | 37.8 | 10.6 | 1.29 | 1.35 | 1.26 | 192 |

Track grip: neon-city 1.0, canyon 0.94, orbital 1.04. Boost multiplier is also scaled 1.05 on canyon.

The driver plans braking over the next 96 m at 16 m/s². Above 1.03 × the local limit it slides; above 1.2 × it spins.

### Boost accounting (fraction of your tank)
```
drain per s  = 0.3 / tank
drift per s  = 0.09 * min(1, 35/R) * driftCharge * (1 + 0.5*min(gapAheadSec/3,1)) / tank
draft per s  = 0.03 * draftStrength / tank
driftCharge: volt 1.0, razor 0.95, flux 1.05, surge 1.18
```
Estimate the charge still to come: sum corner `length / speed` over the remaining corners. If current tank + expected charge exceeds 1.0 before the final lap, spend the excess on the best straights now.

Boost gives ×1.7 acceleration as well as higher top speed, so a launch or corner exit gains more than a kart already near top speed.

### Throttle and draft
`top = vmax * (0.55 + 0.45*throttle) * (1 + 0.09*draft*draftMul) * boost`. Draft strength is about `1 - (gap-3)/22`, only above 15 m/s and beyond about 3.8 m. Use throttle below 1 only to hold a slipstream position; it lowers boost top speed too.

### Mine timing
With follower speed `v` and gap `G` (`-behind.distDelta`), they reach the mine after about `(G - 3.2)/v` s.
- Under 0.5 s: not armed, no hit.
- Moving sideways far enough takes roughly 0.8 s, and they only start if the mine is at least 8 m ahead of them.
```
drop if charges > 0 and behind.lane == you.lane
     and 3.2 + 0.5*v <= G <= 3.2 + 0.8*v
```
Better still when the rival cannot dodge: another kart alongside it, or it is committed to a corner. Mines are rounded toward your lane centre, so be settled in the lane when you drop.

### Contact
Rear contact: the kart behind loses 1.4 × closing speed × the front kart's mass share; above about 5 m/s closing, the **front** kart spins. Side contact above about 2.8 m/s lateral speed spins the lighter one. The driver follows rather than rams a kart in its lane, so contact mostly comes from lane changes. As a light kart, avoid cutting across heavier karts.

### Plan each window
```
t_window = 2.5
for lane in [-1,0,1]:
    gain = corner_rate(lane) over next 2.5 s
         + draft(lane) - blocked_by_kart(lane) - mine(lane)
pick best lane (prefer no switch mid-corner)
boost = finalLap or tank_overflow or (passing and straight)
hazard = mine_rule()
```
`block` and `draft` are re-evaluated during the window; fixed numbers are not.

### Countering presets (inferred from `rivals`)
- **Aggressive Overtaker** (often razor): boosts early and runs low. Let it lead, draft it, pass late; it is weak in hairpins.
- **Boost Saver** (surge): stays full until the final lap. Build a gap before then and keep your own boost for its dump.
- **Slipstream Drafter** (volt): sits in your wake. A mine in the 18 to 28 m band, or a late lane change, breaks it.
- **Defensive Line Holder** (flux): mirrors and drops mines at 9 to 26 m behind in its lane. Never linger in that band in its lane; pass on the longest straight with boost.
- **Balanced**: no single weakness; beat it on inside lines and mine timing.

### Final lap
Count remaining straight metres. Boost-seconds are `tank_fraction * tank / 0.3`. Start the dump when this is at least the time you will spend on straights, so nothing is left. If ahead, `block` into the last corners. If behind, draft, then change lane at the final straight with the tow still active.

### Overtaking sequence
1. Windows before the straight: `draft`, no boost, close to within 12 m.
2. First straight window: switch to a free lane (a fixed number), boost on; the tow is still active for about 2 s.
3. Before the corner: take `inside` if you are alongside or ahead. The driver will not move into a kart that is fully alongside, so holding the inside early also shuts the other kart out.
