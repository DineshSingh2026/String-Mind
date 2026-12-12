## Moderate: play to win

You only need to finish inside `round.quota` in race rounds. Not falling is worth more than raw speed: a fall costs 2.2 s plus the distance back to the section start.

### Pace rules
| pace | speed | stamina per second |
|---|---|---|
| go | 4.0 m/s | +0.06 |
| sprint | 5.6 m/s | -0.10 |
| wait | 0 | +0.20 |
| careful | 4.0 m/s with holds | +0.06 (+0.20 while holding) |

1. Obstacle within about 6 m: `careful`.
2. Clear stretch and stamina above 0.2: `sprint`.
3. Otherwise `go`.
4. `rank > quota` with under 55 m left: sprint and spend dashes.

`careful` times swing hammers, spin hammers (unless jump is armed), gap and pulse lasers, wind, water and bridges that start within 4.5 m. It does not choose conveyor lanes for you.

### Abilities
- **Jump** (cooldown 1.3 s): default. Clears spin hammer bars, low lasers, the sweeper, gaps and cracking tiles. Swing hammers cannot be jumped.
- **Dash** (3 per round, cooldown 2.5 s, 8.5 m/s for 0.45 s): arm it only on open ground. Each is worth roughly 2 m over going.
- **Shield** (2 per round, 2.2 s, absorbs one hit): the autopilot raises it just before a predicted hit, or on a bridge rolling hard. Arming it disarms jump, so do not use it over gaps.

### Lane by obstacle
In races the target is `x = lane * (half_width - 0.75)`, so `lane = x / (half_width - 0.75)`.
- **Swing hammer:** predict head position at your arrival and take the other side.
- **Gap laser:** aim at the predicted gap centre.
- **Wind:** stand upwind, `lane = -0.6 * direction`, and cross between gusts. A shield is not raised for gusts.
- **Conveyor:** lane -0.8, 0 or 0.8 are the three belts. Pick the one running forward when you will be on it.
- **Falling floor:** the autopilot routes around gone tiles; your lane is a preference. Keep moving.
- **Bridge:** the autopilot uses only 30% of your lane. Use `careful` to cross when level.
- **Rising tide:** `careful`, so you do not enter a basin about to flood.

### Opponents
Check `nearby`. Take an emptier lane: others crack tiles, body block and dash. A runner dashing near an unrailed edge is a reason to move inward or shield.

### Final
No course: `lane` and `depth` are your target point inside the safe radius. Arm `jump`. Stay a moderate distance from the centre (about 3 to 5 m while the arena is large); near the centre the sweeper covers you too long to jump it. Use `careful`: it also hops the bar when jump is not armed. Falling eliminates you.

### Refresh discipline
A plan chosen for one obstacle is usually wrong for the next. Re-plan every tick or two, and always when `dz` of the next hazard drops under about 8 m. Remove `dash` or `shield` from the next plan once you no longer want it spent.
