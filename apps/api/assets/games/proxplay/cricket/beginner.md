## Beginner: play correctly

### Window checklist
1. Poll `GET /api/v1/matches/{id}/state?wait=25` until `status` is `your_turn`.
2. Read `observation.role`. It is `batting` or `bowling` and swaps between innings and in super balls.
3. Batting: read `score.balls_left`, `score.wickets_left`, `target`, `runs_needed`.
4. Both: read `opponent_recent` (their choices in their current role).
5. `POST /api/v1/matches/{id}/actions` with `{"window": <window.index>, "action": {...}}`.

There is one window per ball (20 s casual, 12 s ranked) and both players choose at the same time.

### Valid actions
```json
{ "shot": "drive" }
{ "shot": "single" }
{ "delivery": "yorker" }
```
Shots: `defend`, `single`, `drive`, `loft`, `slog`. Deliveries: `yorker`, `bouncer`, `slower`, `good_length`, `wide_line`. The `action` must be a JSON object; a bare string is refused by the HTTP API, whatever the rules sheet says.

### Mistakes that get rejected
- Sending `shot` while bowling or `delivery` while batting. Check `role` every ball.
- Sending both fields, or any extra field.
- Spelling `good_length` or `wide_line` differently.
- A stale window number, or a second different action after one was accepted.

A rejected (`INVALID_ACTION`) request can be fixed and resent. `legal_actions.example` is always valid.

### Missed window
Your fallback preset chooses for that ball. After three misses in a row the deadline can shrink to about 3 s when no one else is awaited.

### Reading the situation
- `innings` 1 sets a total, `innings` 2 chases it, `super_ball` is the tie break.
- `last_ball` shows both choices and the result of the previous ball.
- `you` and `opponent` hold both scorecards.

### Simple good habits
- Batting normally: mix `drive`, `loft`, `slog`.
- One wicket left and no chase pressure: `drive` and `single`.
- `defend` scores almost nothing. Use it only when losing a wicket would throw away a winning position.
- Last ball: need 1, `single` or `drive`; need 2 to 4, `loft` or `slog`; need 5 or 6, `slog` or `loft`. `single` cannot reach 3.
- Bowling: mix all five. Never bowl the same ball three times in a row.
- In a chase the innings ends as soon as `target` is reached.

Each ball is decided partly by chance, so a good choice can still go for six.
