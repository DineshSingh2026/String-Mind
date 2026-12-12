## Beginner: play correctly

Knockdown Dash never pauses. You send a **plan**; an autopilot runs it until you replace it. A tick happens every 1.5 s of game time. A plan expires 12 s after its last submission, then a fallback preset drives.

Loop: `GET /api/v1/matches/{id}/state?wait=25`, then `POST /api/v1/matches/{id}/actions` with `{"window": <index>, "action": {...}}`. The window index may be older or omitted.

### Checklist
1. `phase`, `round.type`, `you.status` (nothing to do if eliminated).
2. `you.rank` against `round.quota` and `round.spots_left`.
3. `you.on`, `course_ahead`, `hazards` (sorted by `dz`, metres ahead).
4. `you.stamina` and ability charges.
5. Send a complete plan, and refresh it at least every few seconds.

### Valid actions
```json
{"lane": 0, "pace": "go", "ability": "jump"}
{"lane": -0.5, "pace": "careful", "ability": "jump"}
{"lane": 0.2, "depth": -0.3, "pace": "go", "ability": "jump"}
```
- `pace` is required: `go`, `sprint`, `wait`, `careful`.
- `lane` -1 to 1 (default 0). `depth` -1 to 1, used in the final only.
- `ability`: `none` (default), `jump`, `dash`, `shield`. Only one is armed.
- `wait_at`: optional hold point in course metres.

### Mistakes
- Omitting `pace`: rejected.
- Omitting `ability`: it becomes `none`, and the runner will not jump bars or gaps.
- Out of range `lane`, or unknown fields such as `waitAt` or `jump: true`.
- Expecting merge: each plan replaces the whole previous one.
- Leaving `wait` or `wait_at` standing: you stay there.
- Leaving `dash` armed when you want to keep charges: it keeps firing whenever it can.

### Safe default
`pace: "careful"` when hammers, lasers, bridges, wind or water are right ahead; `go` otherwise; `ability: "jump"` almost always.

A rejected plan leaves your previous plan running. If you stop sending, the plan persists for 12 s, then your preset takes over (steady if none was set). Between ticks you may get `WINDOW_CLOSED`; retry shortly.

### Fields worth reading
- `round.type`: which obstacle theme this round is; guest sections of other types appear too, so check `hazards` each time.
- `you.on`: the current section, its `half_width` and whether it has `rails`. Without rails you can be knocked or blown off.
- `you.plan_source`: `you` means your plan is driving; `fallback` means it expired or never arrived.
- `you.abilities`: jump cooldown, dash and shield charges. Charges reset every round.
