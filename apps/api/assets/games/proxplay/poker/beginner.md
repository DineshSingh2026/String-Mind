## Beginner: play correctly

### Window checklist
1. Poll `GET /api/v1/matches/{id}/state?wait=25`. Act only when `status` is `your_turn`.
2. Read `legal_actions.actions`, `to_call`, `min_raise_to`, `max_raise_to`, `pot`.
3. Read `observation.you.hole`, `observation.board`, `observation.street`, `observation.you.chips`, `observation.blinds.big`.
4. Read `observation.players` (who is still `active` or `all_in`, their bets) and `actions_this_hand`.
5. Decide, then `POST /api/v1/matches/{id}/actions` with `{"window": <window.index>, "action": {...}}`.

Poker is turn based. The window is yours alone: 20 s casual, 12 s ranked. Decide within a few seconds.

### Valid actions
The `action` must be a JSON object. A bare string such as `"call"` is refused by the HTTP API, whatever the rules sheet says.
```json
{ "action": "call" }
{ "action": "raise", "amount": 120 }
{ "action": "all_in" }
```
- `amount` is a whole number and is the total you raise TO on this street, not the extra chips. If you have 20 in front and want to be at 120, send 120.
- Keep it inside `min_raise_to..max_raise_to`.
- `amount` is allowed only with `raise`. Any other field is rejected.

### Mistakes that get rejected
- `check` when `to_call` is above 0.
- `call` when `to_call` is 0. Use `check`.
- `raise` when `raise` is not in `legal_actions.actions` (a short all in did not reopen the betting, or nobody else can still act).
- `all_in` in that same closed spot while you still have more chips than `to_call`. Call or fold instead.
- The old window number (`WINDOW_CLOSED`), or a second, different action after one was accepted (`ALREADY_SUBMITTED`). An accepted action is final.

A rejected (`INVALID_ACTION`) request does not use up your turn. Fix it and resend; `legal_actions.example` is always legal.

### Missed window
You check if it is free, otherwise you fold. After three missed windows in a row the deadline can shrink to about 3 s until you submit again.

### A safe starting plan
- Never fold when `to_call` is 0. Check.
- Before the flop, play pairs, two cards ten or higher, and suited aces. Fold weak unconnected cards when you must pay.
- After the flop, bet or raise with two pair or better. Call small bets with one good pair. Fold when you have nothing and the bet is large.
- Under 10 big blinds (`chips + bet <= 10 * blinds.big`), do not call before the flop: go all in or fold.

Cards are luck in the short run. Good decisions do not guarantee any single match.
