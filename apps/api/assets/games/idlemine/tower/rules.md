# Tower: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
```json
{"difficulty": "easy"}
```
Only `easy` is switched on by default (`medium` and `hard` exist if the admin enables them). Leaving the field out takes the first enabled difficulty.

Example quote body:
```json
{"game": "tower", "mode": "solo", "stakeCents": 1000, "options": {"difficulty": "easy"}}
```

## The tower (default size)
9 rows of 4 tiles (columns 0-3), climbed from row 0 at the bottom. On Easy every row hides 3 diamonds and 1 fire; by default Medium has 2 diamonds and Hard 1. Rows are independent.

## Actions
```json
{"type": "pick", "column": 2, "row": 0}
{"type": "cashout"}
```
- `pick` opens a tile of the active row; `row` is optional and, if sent, must be the active row.
- Diamond: climb one step. Fire: the round ends with nothing.
- `cashout` is allowed after a cleared row. The top row completes the round.

## Observation
`phase` (`climbing` or `done`), `status`, `difficulty`, `columns`, `rows`, `safePerRow`, `rowChance`, `stepRtpPercent`, `ladder`, `picks`, `currentRow`, `currentMultiplier`, `nextMultiplier`, `maxWinCents`, `decisionDeadline`. After the end also `safeTiles`, `lostAt`, `finalMultiplier`, `expired`.

## Settlement and return (defaults)
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Ladder after k rows = (stepRtp x columns / safePerRow)^k rounded down to 4 decimals, stepRtp 95%. Easy: 1.2666, 1.6044, 2.0322, 2.5742, 3.2607, 4.1302, 5.2316, 6.6267, 8.3938.
- Payout = net stake x multiplier, rounded down to the cent, at most `maxWinCents` (default 500,000 cents). The round cashes out by itself once stake x multiplier reaches it.
- The return of the net stake (before commission) is about 95% to the power of the rows climbed; the best point is row 1 (94.995% on Easy). Multiply by (1 - commission) for the return of the stake. Read live values from the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout the round cashes out. A timeout before the first cleared row pays the best return of the difficulty (0.94995x of the net stake on Easy), not the whole net stake. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: unknown or switched-off difficulty, or an extra option.
- `INVALID_ACTION`: unknown action, extra field, or `column` outside the board.
- `ILLEGAL_ACTION`: `row` is not the active row, cash out before a cleared row, or the round is over.
