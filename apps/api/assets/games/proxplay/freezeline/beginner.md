## Beginner: play correctly

You do not steer or press stop. You set a **plan**, and the built-in autopilot runs it 30 times a second, including the reaction to every signal. Your job is to have a sensible plan in place before the STOP arrives.

### How sending works
- Send `{"window": <window.index>, "action": {...}}`. The game never pauses; `window` may be an older index or omitted, but not a future one.
- The plan applies at the next tick (every 1.5 s) and stays until you replace it. Several sends in one tick: the last wins.
- A warning lasts about 1 s or less, so never try to react to a STOP by hand. Decide in advance.

### Checklist for each tick
1. `status` is `ended`, or `eliminated` is true: stop sending.
2. `observation.phase`: `intro`, `countdown` or `results` is the time to set the plan for the coming round.
3. `observation.round.stage` and `modifiers`: neon, cherry (fog and slick), salt (mirage and dust devils), orbital (low gravity).
4. `observation.you.frame`, `you.tired`, `you.rank`, and `round.quota` / `round.spots_left`.
5. `observation.you.plan_source`: if it says `fallback`, your plan has lapsed. Send one now. `you.plan_age` shows how old yours is.
6. `observation.signal.light`: if it is `warning` or `stop` (or `hidden` in fog with a recent `since_warning`), do not change `pace`, `brake` or `margin`. A change then forces an immediate brake.
7. Send your plan (or resend it; refresh well before 12 s).

### Safe default
Valid everywhere:
```json
{"pace":"jog","brake":"cue","restart":"chime"}
```
On Neon and Orbital, a slightly faster plan that still leaves a good safety margin:
```json
{"pace":"jog","brake":"late","margin":0.25,"restart":"chime","pad":false,"push":false}
```
Taking a different line across the field:
```json
{"pace":"jog","brake":"cue","restart":"chime","lane":-0.6,"pad":false}
```
Leave `restart` on `chime`. In the current engine the chime restarts every stopped robot, so `light` gains no start time and only adds the chance of walking into a double STOP.

### Common invalid actions
- Missing `pace`, or a value outside `walk` / `jog` / `sprint`.
- Extra fields such as `stop`, `move`, `speed` or `x`: any unknown field rejects the whole plan.
- `margin` outside 0..1, `lane` outside -1..1 (`lane` and `margin` may be null).
- `brake` or `restart` set to null (omit them instead); `pad` or `push` as strings or numbers.
- A window index higher than the current one (`WINDOW_NOT_OPEN`).
- `WINDOW_CLOSED` between ticks: just send again.

### If you miss ticks
Your last plan keeps driving for 12 s. After that your fallback preset drives until you send again, and long silences are counted as missed windows. Nothing is lost by resending the same plan.

### Do not
- Do not `sprint` with `cue` or `late` braking before reading the Moderate or Advanced guidance: on several stages it cannot stop in time.
- Do not assume a walk is safer than a jog with `cue`; it is much slower and the round has a quota and a time cap.
