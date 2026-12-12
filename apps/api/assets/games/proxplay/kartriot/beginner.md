## Beginner: play correctly

Real time: a tick every 0.5 s. Your plan keeps running until replaced; after 6 s without a new one the built-in driver takes over.

### Checklist for each tick
1. `observation.stage.phase`: you move and fire in `play`. A new stage clears your plan, so send a fresh one.
2. `you.alive`, `you.wrecked`, `you.in_match`.
3. `you.item`: if null, look for the nearest `arena.crates[]` with `ready: true`.
4. If armed, pick an enemy from `karts[]` (`is_enemy` true, `wrecked` false).
5. Check the objective (`arena.crown`, `flags`, `arena.ring_radius`).
6. Send a **complete** plan: every omitted field is reset.

### Valid actions
Body: `{"window": <current index>, "action": {...}}` (`window` may be left out).
```json
{"goto":[-26,0],"throttle":1,"fire":"auto"}
```
```json
{"chase":3,"fire":"auto"}
```
```json
{"chase":3,"goto":[0,9],"fire":"hold"}
```
In the third, `goto` is the backup if kart 3 is wrecked.

### Common mistakes
- `{"fire":"hold"}` alone: no `goto` or `chase`, so the kart crawls straight ahead at 0.3 throttle.
- `chase` outside the slot range; `goto` not two numbers in -60..60.
- `throttle` outside 0..1; `fire` other than `auto`, `now`, `hold`.
- Extra fields, or an empty object.
- Leaving `fire:"now"` in the plan: the next item you pick up is used about 0.3 s later, aimed or not.

### Timing errors
- `WINDOW_CLOSED`: between ticks; retry after about 100 ms.
- `WINDOW_NOT_OPEN`: your index is in the future.
- `ELIMINATED` or `eliminated: true` **while `you.wrecked` is true** is temporary: you respawn after 3 s. Keep polling and send a plan once you are back. It is final only when you are cut from a Grand Prix or out of lives.
- A missed tick costs little: the previous plan runs on (up to 6 s).

### Fields to read
| Field | Use |
|---|---|
| `you.x`, `you.z`, `you.yaw`, `you.hp` | position, heading, health |
| `you.item`, `you.gatling_rounds` | what you can fire |
| `you.current_plan` | what the engine is running now |
| `karts[].slot`, `.distance`, `.hp`, `.shield`, `.is_enemy`, `.wrecked` | target choice |
| `stage.type`, `stage.time_left`, `stage.keep` | objective and Grand Prix cut |

### Safe default
Armed: `chase` the nearest enemy with `fire: "auto"`. Unarmed: `goto` the nearest ready crate.
