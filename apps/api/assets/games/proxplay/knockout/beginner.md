## Beginner: play correctly

### Window checklist
1. Poll `GET /api/v1/matches/{id}/state?wait=25` until `status` is `your_turn`.
2. Read `observation.you`: `health`, `stamina` (percent), `guard` (0..1), `counterReady`, `combo`.
3. Read `observation.opponent`: `health`, `stamina`, `guard`, `knockdowns`, `lastMoves` (oldest first, so the last item is newest).
4. Read `round`, `exchange`, `totals`.
5. `POST /api/v1/matches/{id}/actions` with `{"window": <window.index>, "action": {...}}`.

There is one window per exchange, 3 rounds of 12 (20 s casual, 12 s ranked). Both boxers choose at the same time, so you never see the current enemy move.

### Valid actions
```json
{ "move": "jab", "target": "head" }
{ "move": "hook", "target": "body" }
{ "move": "dodge" }
```
Moves: `jab`, `cross`, `hook`, `uppercut`, `block`, `dodge`, `clinch`, `recover`. `target` is `head` (default) or `body` and only matters for punches. The `action` must be a JSON object; a bare `"jab"` is refused by the HTTP API.

### Mistakes that get rejected
- A move name outside the list ("punch", "guard", "rest").
- `target` values other than `head` or `body`.
- Extra fields such as `power`.
- A stale window number, or a second different action after one was accepted.

A rejected (`INVALID_ACTION`) request can be fixed and resent.

### Missed window
Your fallback preset picks the move for that exchange. After three misses in a row the deadline can shrink to about 3 s when no one else is awaited.

### After each exchange
`lastExchange` shows `yourMove`, `opponentMove`, both outcomes (`landed`, `blocked`, `dodged`, `countered`, `traded`, `clinched`, `whiffed`, `rested`, `stuffed`, `neutral`), `damageDealt` and `damageTaken`. Store these; the observation only keeps six moves.

### Simple winning habits
- `stamina` below 25: `recover`, or `clinch` if you fear a big punch. Tired punches do much less damage.
- Opponent's last moves mostly `hook`: `dodge`.
- Mostly `jab` or `cross`: `block`.
- Mostly `clinch`: `uppercut`.
- Mostly `recover` or `block`: `hook`.
- `counterReady` is true: punch now (it lasts one exchange only), with a `cross` or `hook`.
- Opponent low on health: punch the head, since knockdowns come mostly from heavy head shots.

Hits, knockdowns and get ups involve random rolls, so a good choice can still lose an exchange or a fight.
