## Beginner: play correctly

Survival Crown never pauses. A tick happens every 0.5 s; your latest plan stays active for up to 6 s, then a fallback driver takes over. Losing all health, or being cut at a time cap, ends your match.

Read `GET /api/v1/matches/{id}/state?wait=25`, send `POST /api/v1/matches/{id}/actions` with `{"window": <index>, "action": {...}}` (the index may be omitted).

### Checklist
1. `round.phase`, `round.type`, `round.time_left`, `round.keep`, `round.alive`.
2. `you.hp`, `you.shield`, `you.weapon`, `you.armor`, `you.medkits`, `you.dash_ready`.
3. Danger first: `meteors`, `arena.zone` (stay inside `radius`), `incoming`.
4. `enemies` (only those within 34 m and in line of sight), then `pickups`.
5. Send one complete plan: where to move, whom to aim at, fire or not.

### Valid actions
```json
{"goto": [4, -6], "aim": 3, "fire": true, "use": "none"}
{"move": [0.7, -0.7], "use": "dash"}
{"land": [12, 5]}
```
- `goto` [x, z] walks around cover and overrides `move` [dx, dz] (each -1 to 1).
- `aim` is an enemy slot number; `fire` true shoots when it can.
- `use`: `none`, `dash`, `medkit`.
- `land`: Drop Zone only, before the pods fall, at most 14 m from `you.drop_lane`.

### Mistakes
- A plan with only `aim` and `fire` stops you moving: each plan replaces the last.
- Omitting `fire` means no shooting.
- Aiming at a slot that is hidden or dead: nothing happens.
- Firing in the first seconds of Drop Zone (see `firing_allowed_in`).
- Leaving `use: "medkit"` standing: it drinks your second kit right after the first if you are still hurt.
- Sending `land` too early: plans older than 6 s are replaced. Send it during the countdown and keep `land` in every plan until play starts.
- Unknown fields or non boolean `fire`: rejected.

A rejected plan leaves your previous plan running. If you send nothing for 6 s the fallback driver plays your robot.

### Survival basics
- `round.keep` is how many go through. Surviving counts for more than kills.
- Every round restores hp to 100 and clears shield.
- `pickups` are collected by walking within about 1.8 m of them.

### Round clock
Each round has a 5 s intro, a 3 s countdown, play, and 5 s of results. `phase` tells you which; movement and shooting only happen in `play`.
