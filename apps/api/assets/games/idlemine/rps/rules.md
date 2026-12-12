# Rock Paper Scissors: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
Manual play needs no options:
```json
{}
```
Auto play (while the admin offers it) names 1-20 hands up front and plays the whole round when the match starts:
```json
{"hands": ["rock", "paper", "scissors"]}
```
Example quote body:
```json
{"game": "rps", "mode": "solo", "stakeCents": 1000, "options": {}}
```

## Actions (manual play)
```json
{"type": "play", "hand": "rock", "round": 0}
{"type": "cashout"}
```
- `hand` is `rock`, `paper` or `scissors`. `round` is optional; if sent it must equal `observation.round`.
- Win: one step up the ladder. Draw: nothing changes. Loss: the round ends with nothing.
- `cashout` is allowed after at least one win (`cash_out` is also accepted).
- The last hand completes the round. If every hand was a draw it pays the full-completion multiplier.
- Every house hand is drawn uniformly when the match starts and stays hidden until played.

## Observation
`phase` (`playing` or `done`), `status`, `auto`, `hands`, `round`, `handsLeft`, `ladder` (multiplier after 1, 2, ... wins), `drawPayout`, `plays`, `wins`, `multiplier`, `nextMultiplier`, `maxWinCents`, `netStakeCents`, `decisionDeadline`. After the end also `opponents`, `finalMultiplier`, `expired`.

## Settlement and return (defaults)
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Ladder: 0.93 x 2^wins (1.86x, 3.72x, 7.44x, ...), up to 20 hands; full-completion payout with no win 0.93x.
- Payout = net stake x multiplier, rounded down to the cent, at most `maxWinCents` (default 1,000,000 cents, or a lower max win per round). A win that reaches it cashes the round out.
- Every way of stopping returns 93% of the net stake (before commission); multiply by (1 - commission) for the return of the stake. Read live values from the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout it cashes out after a win, otherwise pays the full-completion 0.93x. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: an extra option, a bad hand, more than the allowed hands, or auto while switched off.
- `INVALID_ACTION`: unknown action, extra field, or bad `hand`.
- `ILLEGAL_ACTION`: stale `round`, cash out without a win, or the round is over.
