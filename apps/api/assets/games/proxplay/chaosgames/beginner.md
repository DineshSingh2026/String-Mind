## Beginner: play correctly

Chaos Games never pauses. A tick happens every 0.5 s; your latest plan stays active up to 6 s, then a built in driver takes over. Read `GET /api/v1/matches/{id}/state?wait=25`, send `POST /api/v1/matches/{id}/actions` with `{"window": <index>, "action": {...}}` (the index may be omitted).

### Checklist
1. `round.type`, `round.phase`, `round.mini.kind` (arena stage), `round.keep`.
2. `you.x/y/z`, `you.on`, `you.grounded`, `you.stunned`, `you.dive_ready`, `you.push_ready`, `you.qualified`.
3. `platforms`: position, velocity and `state` of the one you stand on and the next one.
4. `obstacles` near you.
5. Send a destination plus the abilities you need.

### Valid actions
```json
{"goto": [0, 20], "auto_jump": true}
{"goto": [2.5, 14], "jump": true, "auto_jump": true}
{"move": [1, 0], "dive": true}
```
- `goto` [x, z] overrides `move` [dx, dz].
- `jump`: one jump, as soon as you are standing.
- `auto_jump`: the engine jumps at platform edges (when running fast) and over low bars.
- `dive`: low lunge that goes under high arms (2.8 s cooldown).
- `push`: shove the runner in front within 1.6 m (Push Clash and Grand Chaos only).

### Mistakes
- Forgetting `auto_jump: true` (default false).
- Sending only `{"jump": true}`: with no `goto` or `move` you stop running.
- Writing `autoJump`: unknown field, rejected.
- Resending `jump: true` every tick: each new plan jumps again.
- Walking slowly off a ledge: auto jump needs at least 4.6 m/s. Below that, do not count on it to stop you.
- Steering after you have qualified or been eliminated: it does nothing.

In the two races a fall respawns you at your checkpoint after 1.8 s. In the arena stages a fall eliminates you, so stay away from edges there.

A rejected plan leaves your previous one running. If you send nothing for 6 s the driver plays for you.

### Fields worth reading
- `platforms[].state`: `solid` is safe; `warning`, `cracked`, `lava` and `gone` are not safe to stay on.
- `others`: rivals within 18 m.
- `course`: `finish_z`, tower `top`, or arena `radius` and `ring_drops`.

### Stage order
Obstacle Dash, Tower Climb, Chaos Arena, Grand Chaos. Each has a 5 s intro and 3 s countdown before `play`; plans only move you during play.
