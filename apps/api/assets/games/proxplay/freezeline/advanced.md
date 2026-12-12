## Advanced: play optimally

### Signal machine
Each cycle is: eye charge 0.25 s, warning (`warn`), STOP, then the next green. The grace of 0.3 s counts from the start of STOP.

| Stage | length m | cap s | green s | STOP s | warn | brake x | short green | flicker | double STOP | rows / pads |
|---|---|---|---|---|---|---|---|---|---|---|
| neon | 46 | 75 | 2.4-5.2 | 1.8-3.4 | 0.85 | 1 | 12% | 14% | 8% | 2 / 8 |
| cherry | 50 | 80 | 2.2-4.8 | 1.8-3.6 | 0.85 | 1 | 16% | 10% | 16% | 3 / 6 |
| salt | 56 | 85 | 2.0-4.6 | 1.8-3.6 | 0.80 | 1 | 18% | 40% | 18% | 1 / 5 |
| orbital | 44 | 90 | 1.9-4.4 | 1.8-3.6 | 1.05 | 0.7, accel x0.8 | 20% | 16% | 26% | 2 / 3 |

- The first green of a round is long (roughly 4 to 6 s) and has no flicker. The first cycle cannot be a double STOP.
- Short greens last 0.9 to 1.5 s and get 8 points more likely after 60% of the time cap.
- A flicker only appears in a green longer than 2.2 s.
- Fog hides the eye: `signal.light` reads `hidden` except for the warning. Use `signal.sound` and `since_go_chime` / `since_warning`.

### Pace physics (dash frame, before stage factors)
| pace | speed m/s | accel | brake | stop s |
|---|---|---|---|---|
| walk | 1.7 | 5.5 | 15 | 0.11 |
| jog | 3.3 | 5.5 | 7.5 | 0.44 |
| sprint | 5.2 | 5.0 | 5.2 | 1.00 |

Frames: glide speed x1.04, brake x0.94, mass 0.85. anchor speed x0.96, brake x1.08, mass 1.25. spark speed x0.98, accel x1.15, mass 0.95. Slick: brake x0.55.

### Safety computation
```
stop   = speed*frame_speed / (brake*frame_brake*stage_brake*(slick?0.55:1))
need   = stop - 0.15/brake_rate          # time to drop under zap speed
window = warn + 0.3  (+0.25 if brake=="early" and the eye is visible)
react  = uniform 0.08..0.20
safe on every roll if need + 0.20 <= window
```
For `late`, the brake time after the warning starts is `max(react, warn + 0.3 - stop - margin + noise)`, with `noise` uniform in +/-A, `A = 0.08 + 0.1*min(1.2, v/5.5)` (jog about 0.14, sprint about 0.175). So timing risk vanishes once `margin >= A - 0.15/brake_rate`, but the react floor never goes away: if `stop` is already close to `window`, `late` is no safer than `cue`.

### Measured zap odds per STOP
From runs of the engine with one robot, no contacts:

| Plan | neon | cherry | orbital |
|---|---|---|---|
| jog cue | 0 | 0 | 0 |
| jog late 0.15 | 0 | about 4% (dash) | 0 |
| jog late 0.05 | 4-11% | 8-15% | 2-8% |
| jog late 0 | 18-29% | 22-30% | 14-24% |
| sprint cue, dash | 0 | about 15% | about 97% |
| sprint cue, glide | about 66% | about 68% | about 94% |
| sprint cue, anchor | 0 | about 12% | about 16% |
| sprint early, dash | 0 | as cue (fog) | 0 |

On salt, even careful plans lose about 6-7% per STOP in these runs because dust devils shove robots. `walk` does not remove that. `early` sprint stayed near that baseline.

### Dust devils (salt)
Radius 1.5, moving on sine paths; positions and velocities are in `dust_devils`. The autopilot dodges devils from 3 m behind to 8 m ahead, but a fast-moving one can still catch you, including while you are stopped. Pick the `lane` away from where their `vx` is taking them. Pads did not measurably reduce this loss, and pad diving added risk elsewhere.

### Pads
A free pad you are standing on (within 0.85 m) when the grace expires protects you for that whole STOP, then goes dark for the round, even if you were not moving. With `pad:true`, a warning triggers a dive if the pad is within about `v*(warn+0.3)*0.6` m; the dive replaces braking, and sideways speed is limited, so it can miss. Keep `pad:false` on a safe plan so you do not waste pads or take detours.

### Round and endgame logic
```
if racing <= spots_left:            plan = jog/cue           # just finish before the cap
elif rank <= quota - margin_of_comfort: plan = cruise
else:
    need_speed = you.to_line / time_left
    sprint only if the safety computation passes for your frame
```
- Quotas: 16 field 10, 6, 4 and 3 podium; 32 field 20, 12, 6; 50 field 30, 16, 8. The final ends when 3 have crossed; winning means crossing first.
- Early rounds: survival first. Many places and zapped rivals do the cutting for you.
- Final: only first wins. Orbital is 44 m; a safe `early` sprint (non-glide) is the speed weapon on the long opening green. Return to jog when tired.
- Flicker with `early` braking costs you a stop and a restart (about 0.35 s plus re-acceleration). On salt, where flickers are frequent, this makes `early` slower than it looks; use it only for sprinting.

### Changing plans
Send changes during green or between rounds. Any change of `pace`, `brake` or `margin` during a warning or STOP triggers a brake. A plan persists across rounds, so replace it during `results` or `intro` before the new stage; an orbital round started on a neon sprint plan is a likely zap.

### Opponent model (built-in presets)
House robots use a random preset and frame. Their plan is not shown; infer it from `nearby` motion.
- **steady**: jog on cue, sprints only when behind. Rarely fails; beat it on pace with late braking.
- **daredevil**: sprint, late, margin 0.08 to 0.2, often restarting on the light. It leads early and is exposed to glide, slick, orbital and double STOPs. You need not chase it.
- **reader**: sprints fresh greens, jogs old ones, hunts pads.
- **bumper**: jogs behind rivals, late margin 0.04 to 0.14, pushes. Change `lane` if it lines up behind you; its thin margin often catches itself.
- **clock**: cruises, speeds up when near the cut, uses pads.

Contacts: lighter robots are displaced more. A hard enough bump (over 0.7 m/s closing speed) during STOP can zap the one hit. Robots without `push` automatically ease off behind a rival within 1 m.

Randomness in signal timing, reaction time and dust devils means no plan is certain.
