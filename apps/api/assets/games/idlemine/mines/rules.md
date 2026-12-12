# Mines: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
```json
{"mines": 5}
```
`mines` is a whole number: 3 to 24 by default (admin-set). The default board is 5x5, tiles 0-24 counted row by row (the admin can change the board size; read `gridSize`).

Example quote body:
```json
{"game": "mines", "mode": "solo", "stakeCents": 1000, "options": {"mines": 5}}
```

## Actions
```json
{"type": "reveal", "tile": 12}
{"type": "cashout"}
```
- `reveal` opens one closed tile. A safe tile raises the multiplier. A mine ends the match with 0.
- `cashout` is allowed after at least one safe pick.
- Opening every safe tile completes the match.

## Observation
`phase` (`picking` or `done`), `status`, `gridSize`, `mineCount`, `revealed` (open tiles), `safePicks`, `safeLeft`, `ladder` (multiplier after 1, 2, ... safe picks), `currentMultiplier`, `nextMultiplier`, `nextSafeChance`, `maxWinCents`, `decisionDeadline`. When the match is over also `mines`, `hitMine`, `finalMultiplier`, `expired`.

## Settlement
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Payout = net stake x multiplier, rounded down to the cent, at most `maxWinCents` (default 500,000 cents).
- The match cashes out by itself once stake x multiplier reaches `maxWinCents`.

## Multipliers and return (defaults)
Multiplier after S safe picks = RTP / P(S safe picks in a row), with RTP 95% by default. Every stopping point therefore returns 95% of the net stake (before commission); multiply by (1 - commission) for the return of the stake. The admin can change the RTP, the mine range, the board and the cap: read the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout the match cashes out at the current multiplier; before the first safe pick the net stake is returned.

## Game errors
- `INVALID_OPTIONS`: `mines` missing, outside the range, or an extra option.
- `INVALID_ACTION`: unknown action, extra field, or `tile` outside the board.
- `ILLEGAL_ACTION`: tile already open, cash out before a safe pick, or the match is over.
