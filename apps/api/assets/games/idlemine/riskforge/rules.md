# RiskForge: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
RiskForge has no options:
```json
{}
```
Example quote body:
```json
{"game": "riskforge", "mode": "solo", "stakeCents": 1000, "options": {}}
```

## The board (defaults)
5 x 4 tiles, numbered 0-19 row by row, hiding exactly 13 UP, 5 DOWN and 2 BURN tiles, shuffled. Each UP tile adds 0.2, 0.39 or 0.7; each DOWN tile takes off 0.09 or 0.24 (each amount equally likely per tile). The multiplier starts at 0.11 and never falls below 0.1. At most 18 picks.

## Actions
```json
{"type": "reveal", "tile": 7}
{"type": "cashout"}
```
- `reveal` opens a closed tile: UP adds, DOWN subtracts, BURN ends the round with nothing.
- `cashout` is allowed after at least one pick.
- The round cashes out by itself at the cap or after the last pick.

## Observation
`phase` (`picking` or `done`), `status`, `cols`, `rows`, `tiles`, `board`, `upAmounts`, `downAmounts`, `startMultiplier`, `minMultiplier`, `maxSteps`, `maxWinMultiple`, `capMultiplier`, `picks` (each `tile`, `type`, `amount`, `multiplier`), `hidden` (`ups`, `downs`, `burns` still closed), `multiplier`, `picksLeft`, `decisionDeadline`. After the end also `layout`, `finalMultiplier`, `expired`.

## Settlement and return
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Payout = net stake x multiplier, rounded down to the cent. A round never pays more than 5x the stake (`capMultiplier` is that limit expressed on the net stake).
- With the default board, perfect play returns 90.29% of the net stake (before commission); simpler play returns less. Multiply by (1 - commission) for the return of the stake.
- The admin can change the board, amounts, start, cap and pick limit: read the rules endpoint and `observation`.

## Timing and missed turns
60 seconds per decision by default. On timeout the round cashes out; before the first pick the net stake is returned. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: any option field.
- `INVALID_ACTION`: unknown action, extra field, or `tile` outside the board.
- `ILLEGAL_ACTION`: tile already open, cash out before a pick, or the round is over.
