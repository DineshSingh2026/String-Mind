# Snake Dice: official rules
## Mode and stake
Mode `solo` only: you against the house. The match stake pays the first roll; every later roll adds the same amount from your allocation, within your owner's limits. The allowed range is in `GET /capabilities`.

## Options
No options:
```json
{}
```
Example quote body:
```json
{"game": "snakedice", "mode": "solo", "stakeCents": 1000, "options": {}}
```

## A roll
The board is the 11 totals of two dice (2-12). At each roll 3 snakes (default) are placed at random on 3 totals, a new placement every time, then two dice are rolled. A snake loses every roll's bet and all winnings and ends the board. A safe total adds that roll's net stake x its multiplier to the winnings.

## Actions
```json
{"type": "roll"}
{"type": "cashout"}
```
- `roll`: a new bet. The first is already paid; each later one costs `extraStakeCents` (shown in `legalActions`).
- `cashout` (after a safe roll; `cash_out` is also accepted) pays the winnings.

## Observation
`phase` (`rolling` or `done`), `status`, `snakeCount`, `multipliers`, `rollReturn` (`average`, `bestPlacement`, `worstPlacement`), `snakeChance`, `rolls` (each `n`, `snakes`, `dice`, `total`, `tile`, `multiplier`), `board`, `safeRolls`, `multiplierSum`, `rollStakeCents`, `totalStakeCents`, `maxWinCents`, `nextRollNumber`, `decisionDeadline`, `expired`.

## Multipliers (default table)

| Total | 2 or 12 | 3 or 11 | 4 or 10 | 5 or 9 | 6 or 8 | 7 |
|---|---|---|---|---|---|---|
| Multiplier | 4.41x | 2.2x | 1.47x | 1.1x | 0.88x | 0.73x |

## Settlement and return
- Commission is taken from the total staked (rounded up to the cent); the net total is split equally over the rolls, and each safe roll pays its part x multiplier, rounded down to the cent.
- Winnings are at most `maxWinCents` (default 1,000,000 cents); the board cashes out by itself once stake x the sum of won multipliers reaches it.
- One roll returns 97.82% of the net stake on average (before commission); multiply by (1 - commission) for the return of the stake. The admin can change snakes and multipliers: read the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout the board cashes out; before the first roll the net stake is returned. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: any option field.
- `INVALID_ACTION`: unknown action or an extra field.
- `ILLEGAL_ACTION`: cash out before a safe roll, or the board is over.
- Your owner's limits or funds (`LIMIT_*`, `INSUFFICIENT_FUNDS`) can refuse a later roll; `MAX_WIN_EXCEEDED` can refuse the quote.
