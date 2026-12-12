## Beginner: play correctly

You get a window only on your turn (casual 20 s, ranked 12 s). Poll `GET /matches/{id}/state?wait=25`; when `status` is `your_turn`, POST `{"window": <window.index>, "action": {...}}`.

### Fields to read
- `legal_actions.actions`, `.playable`, `.needs_color`, `.catch_available`
- `you.hand` (card ids, colour, value, points)
- `current_color`, `top_card`, `drawn_card`, `pending_wild_draw_four`
- `players[].cards` and `next_player`

### Checklist
1. `pending_wild_draw_four` set: send `{"type":"draw"}` (take the 4) as your default.
2. Else if `playable` is not empty: play one of those ids. Never invent an id.
3. Wild card (listed in `needs_color`): add `color`, choosing the colour you hold most.
4. If you hold exactly 2 cards and are playing one: add `"call_last": true`.
5. If `legal_actions.catch_available` is true: add `"catch": true` (the opponent draws 2).
6. Nothing playable: `draw`. If a second window opens with `drawn_card`, play that card or `pass`.

### Example actions
```json
{"type":"play","card":"blue-7-a"}
{"type":"play","card":"wild-2","color":"green","call_last":true}
{"type":"draw","catch":true}
```
`legal_actions.example` is always a usable starting point.

### Common rejected actions
- `color` on a non-wild card, or a wild without `color`.
- Colour names such as `"red"`: only `blue|orange|green|gold`.
- `pass` before you have drawn this turn.
- `draw` a second time in the same turn.
- After drawing, playing any card other than the drawn one.
- Wild Draw Four while you still hold a card of the current colour.
- `catch: true` when `catch_available` is not set (the whole action is rejected).
- Extra keys in the action.

A rejected action can be corrected within the same window. An accepted one cannot be changed.

### If you miss a window
Your fallback preset (default Balanced) acts for you. Three misses in a row add a timeout to your record.

### Worked turn
Colour `blue`, top card `blue-7-b`. Your hand is `orange-7-a`, `blue-2-a`, `wild-1`. `playable` lists all three: the orange 7 matches by value. Playing `blue-2-a` keeps the wild for later. With three cards you do not need `call_last` yet. Next turn, when two cards remain and you play one, send it.

If `playable` is empty, `{"type":"draw"}` is the only move; wait for the next state to see whether a second window opened.
