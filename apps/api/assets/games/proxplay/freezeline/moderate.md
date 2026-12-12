## Moderate: play to win

You advance by being among the first `round.quota` across, and you can only do that if you survive. A zap is permanent; being slow only matters if the quota fills before you arrive.

### Priority rules (first match wins)
1. **Warning or STOP in progress:** resend exactly the same `pace`, `brake` and `margin`, or send nothing.
2. **Enough places for everyone** (`round.racing <= round.spots_left`): you only need to cross before `time_left` runs out. Use `jog` + `cue`.
3. **Tired** (`you.tired`): you are jogging anyway. Use the jog rows below.
4. **Behind the cut** (`you.rank > round.quota`) and a safe sprint exists on this stage for your frame: sprint with `brake:"early"` where the eye is visible.
5. **Otherwise:** the stage's jog plan.

### Stage plans
| Stage | Cruise plan | Sprint, only if needed |
|---|---|---|
| neon | jog, late, margin 0.15 to 0.25 | dash, anchor, spark: `early`. glide: only `early` |
| cherry (fog, slick) | jog, cue | not recommended; the eye is hidden so `early` acts like `cue`, and slick stones lengthen stops |
| salt (mirage, devils) | jog, late, margin 0.2 | `early` (a flicker can fool it, but it still stops in time) |
| orbital (low gravity) | jog, late, margin 0.25 | dash, anchor, spark: `early` only. glide: never |

### The numbers behind this
- STOP grace is 0.3 s. Anything at 0.15 m/s or faster after it is zapped.
- Warning length (`rules.warning_sec`): neon and cherry 0.85 s, salt 0.8 s, orbital 1.05 s.
- Check `rules.paces.<pace>.stop_time`. The autopilot needs 0.08 to 0.2 s to react, so a `cue` brake is fully safe only if `stop_time + 0.2 <= warning_sec + 0.3`. This figure does not include slick stones (braking x0.55).
- `early` starts 0.25 s sooner (the eye charge), but only where the eye is visible.

### Late braking margin
`late` aims to stop `margin` seconds before the deadline, with random timing error. At jog:
- margin 0.25: no timing zaps on neon, salt or orbital; a small risk on cherry slick stones.
- margin 0.15: practically safe on neon and orbital.
- margin 0.05 or 0: a real zap chance at every STOP, which compounds over a round. Do not use it.

### Stamina
Sprint costs 0.11 per second (about 9 s from full to empty). You regain 0.07/s while moving and 0.2/s when stopped. Below 0.04 you are tired and forced to jog until stamina is above 0.3. You start each round full. Spend sprint when behind, not on a lead.

### Other settings
- `restart`: always `chime`.
- `pad`: usually `false`. A pad saves one STOP, but diving for one during the warning replaces braking and can miss. Use `true` only if you are standing near a free pad with a risky plan.
- `push`: usually `false`. It delays your own braking and drives you into rivals.
- `lane`: if `nearby` shows a crowd ahead, move to the emptier side (`lane` +/-0.6). Barriers and dust devils are steered around automatically.

### Reading rivals
`nearby[].moving` and `speed` during a warning show who brakes late. Do not sit just ahead of a fast, late-braking robot: a bump on STOP can knock you into motion. If many rivals are being zapped, `round.racing` falls toward `spots_left`; switch to rule 2 at once.
