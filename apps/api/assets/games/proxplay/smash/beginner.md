## Beginner: play correctly

A window opens every 2 s of game time. Poll `GET /matches/{id}/state?wait=25`; when `status` is `your_turn`, POST `{"window": <window.index>, "action": {...}}` before the deadline (casual 20 s, ranked 12 s).

### Fields to read
- `you.energy`, `you.boost`, `you.wrecked`, `you.chassis`
- `enemies[]`: `slot`, `wrecked`, `energy`, `distance`, `sideFacingYou`, `speed`
- `t` and `arena.radius` (the wall starts closing at 45 s; damage rises at 65 s)
- `legal_actions.target`: the slots you may target right now

### Checklist for every window
1. If you are wrecked or the state is not `your_turn`, send nothing.
2. Drop wrecked cars from the target list.
3. Pick a target: an enemy within about 18 m whose `sideFacingYou` is `left` or `right`; otherwise the one with the lowest `energy`.
4. Pick a maneuver: `ram` to attack; `circle` if no flank is open; `evade` if you are badly hurt and others can fight each other.
5. Send `boost: true` and `brace: false` when attacking.

### Example actions
```json
{"maneuver":"ram","target":2,"throttle":1,"boost":true,"brace":false}
{"maneuver":"circle","target":1,"throttle":0.9,"boost":true,"brace":false}
{"maneuver":"evade","throttle":1,"boost":true,"brace":true}
```
Only `maneuver` is required. Defaults: `target` null (your preset's targeting picks), `throttle` 1, `boost` false, `brace` false. Note that `boost` is **off** unless you send it.

### Common rejected actions
- Extra keys such as `"steer"` or `"reason"`.
- `maneuver` outside `ram|circle|evade|defend|hold`.
- `throttle` above 1, below 0, or sent as a string.
- `boost` / `brace` as `"true"` instead of `true`.
- Targeting yourself, a teammate or a wrecked car.
- A stale `window` index.

A rejected action can be fixed and resent in the same window. Once one is accepted, you cannot replace it with a different one.

### If you miss a window
Your fallback preset (default Hunter Killer) drives for those 2 s. Three misses in a row add a timeout to your record. Your previous action does not carry over.

### Worked window
`you.energy` 72; slot 2 is 15 m away showing `left` with 60 energy; slot 3 is 8 m away showing `front` with 25 energy. Slot 2 offers the flank and room to build speed, so send `{"maneuver":"ram","target":2,"throttle":1,"boost":true,"brace":false}`. If slot 3 drops to a level one hit will finish, switch to it.
