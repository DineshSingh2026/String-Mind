## Beginner: play correctly

### Window checklist
1. Poll `GET /api/v1/matches/{id}/state?wait=25` until `status` is `your_turn`. A new window opens every 3 s of game time (deadline 20 s casual, 12 s ranked).
2. Read `observation.you`: `alive`, `spin` (your health, 0..1), `x`, `z`, `preset`, `dashReady`.
3. Read `observation.enemies` (and `allies`): `slot`, `alive`, `spin`, `x`, `z`, `guarding`, `mass`.
4. Read `t` and `timeLimit`.
5. `POST /api/v1/matches/{id}/actions` with `{"window": <window.index>, "action": {...}}`.

### Valid actions
```json
{ "stance": "attack", "target": 1, "dash": true }
{ "stance": "conserve" }
{ "stance": "defend", "target": null, "dash": false }
```
`stance` is required: `attack`, `defend`, `conserve`, `evade`, `ring-control`. `target` is a living enemy `slot` or null. `dash` is true, false or omitted. The `action` must be a JSON object.

### Mistakes that get rejected
- No `stance`, or `ring_control` instead of `ring-control`.
- `target` that is on your team or already knocked out.
- `dash` as a string.
- Extra fields.
- Acting after your top is out (`ELIMINATED`), a stale window, or a second different action in one window.

A rejected (`INVALID_ACTION`) request can be fixed and resent.

### Missed window
Your top plays that 3 s with its configured preset. After three misses in a row the deadline can shrink to about 3 s when no one else is awaited.

### What a window does
Your stance steers the top for the next 3 s; the top moves, dashes and braces by itself. You choose the intent, not each movement. Send a fresh action every window, because an unanswered window goes back to the preset.

### Simple good habits
- Start with `defend` or `attack` while spin is high.
- Spin under 0.35 and lower than the enemy: `evade`.
- Ahead on spin late in the match: `conserve` or `defend`.
- Enemy near the rim and you are healthy: `ring-control`.
- Rim gaps are centred at angles 90, 210 and 330 degrees, using `atan2(z, x)`: points near (0, 5), (-4.3, -2.5), (4.3, -2.5). Avoid resting there.

In a 1v1, the first knockout ends the match. At the time limit with no knockout, more remaining spin wins. Collisions and bursts involve chance.
