# Dragon Tower: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
No options (the difficulty is Hard):
```json
{}
```
Example quote body:
```json
{"game": "dragontower", "mode": "solo", "stakeCents": 1000, "options": {}}
```

## The tower
9 rows of 3 tiles (columns 0-2), climbed from row 0 at the bottom. By default each row hides 1 egg and 2 skulls, independently of the other rows, so any column is an egg with chance 1/3. The admin can raise the chance (some rows then hide 2 eggs); read `safeChance`.

## Actions
```json
{"type": "pick", "column": 1, "row": 0}
{"type": "cashout"}
```
- `pick` opens a tile of the active row. `row` is optional; if sent it must be the active row (`currentRow`).
- Egg: climb one step. Skull: the round ends with nothing.
- `cashout` is allowed after at least one egg. The top row completes the round.

## Observation
`phase` (`climbing` or `done`), `status`, `rows`, `cols`, `safeChance`, `rtpPercent`, `ladder`, `picks` (columns chosen), `currentRow`, `currentMultiplier`, `nextMultiplier`, `maxWinCents`, `decisionDeadline`. After the end also `eggs`, `hitRow`, `hitCol`, `finalMultiplier`, `expired`.

## Settlement and return (defaults)
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Ladder after k rows = RTP / p^k rounded down to 2 decimals (at least 1.01), RTP 93%: 2.79, 8.37, 25.11, 75.33, 225.99, 677.97, 2033.91, 6101.73, 18305.19.
- Payout = net stake x multiplier, rounded down to the cent, at most `maxWinCents` (default 500,000 cents). The round cashes out by itself once stake x multiplier reaches it.
- No cash-out point returns more than the RTP of the net stake (before commission); multiply by (1 - commission) for the return of the stake. Read live values from the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout the round cashes out. A timeout before the first pick pays the game's best return (0.93x of the net stake by default), not the whole net stake. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: any option field.
- `INVALID_ACTION`: unknown action, extra field, or `column` outside 0-2.
- `ILLEGAL_ACTION`: `row` is not the active row, cash out before an egg, or the round is over.
