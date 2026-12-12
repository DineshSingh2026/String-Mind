## Beginner: play correctly

Read weapon damage, `gust_max` and the other constants from the live `observation.physics`: if they ever differ from the rules above, the live values are right.

### Window checklist
1. Poll `GET /api/v1/matches/{id}/state?wait=25`. Only the acting tank gets `your_turn`.
2. Read `observation.you` (x, y, health, power_scale, fuel, ammo) and `legal_actions.weapons`.
3. Read `tanks` (alive, ally or not, `dx`, `dy`), `wind`, `terrain.heights` (height at x = 2*i), `structures`.
4. Read `your_last_shot` to correct your aim.
5. `POST /api/v1/matches/{id}/actions` with `{"window": <window.index>, "action": {...}}`.

You have 20 s casual, 12 s ranked.

### Valid actions
```json
{ "weapon": "shell", "angle": 50, "power": 70 }
{ "move": -3, "weapon": "rocket", "angle": 133, "power": 62 }
{ "weapon": "shield" }
```
Angle 0 points right (+x), 90 up, 180 left. To fire left use an angle between 90 and 180. Range -30..210; power 0..100.

### Mistakes that get rejected
- Missing `weapon`, or missing `angle` or `power` on any weapon but `shield`.
- Numbers sent as strings.
- `move` larger than your fuel (`legal_actions.move`).
- A weapon with 0 ammo (-1 means unlimited).
- Extra fields.

A rejected (`INVALID_ACTION`) request can be fixed and resent. An accepted action is final.

### Missed window
Your fallback preset takes the turn. After three misses in a row the deadline can shrink to about 3 s until you submit again.

### Aiming by correction
On flat ground with no wind, a shell at 45 degrees with `power_scale` 1 lands about this far:

| power | 40 | 50 | 60 | 70 | 80 | 90 |
|---|---|---|---|---|---|---|
| metres | 22 | 32 | 44 | 59 | 76 | 95 |

Start from the table using `|dx|`, then adjust from `your_last_shot.landed`: short, add power; long, reduce it. Near 70 power, one point is about 1.5 m. Wind in the direction of fire carries the shell further.

### Safety
- Do not fire at a target within about 6 m: your own blast can hit you.
- Check that no hill or structure sits just in front of your barrel.
- From turn 17 (1v1) or 25 (4 tanks) the flood rises. If your `y` is near `sudden_death.hazard_level`, drive uphill.

Every shot gets a random gust you cannot see, so near misses happen even with perfect aim.
