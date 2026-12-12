# Bars: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one board. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "tiles": [0, 7, 14] }
```
- `tiles`: 1 to 5 different integers 0-29, numbered row by row on a board of 5 columns and 6 rows. The number of tiles is the number of bars. The operator may lower the maximum (`limits.maxBars`).
- `bars` may be sent as well, but must equal the number of tiles. No other fields.

## The board
Every one of the 30 tiles gets its own value, drawn independently by weight. With b bars, each value is `floor(base x 5 / b)` to the cent.

| weight (of 1000) | 415 | 300 | 130 | 80 | 55 | 20 |
|---|---|---|---|---|---|---|
| base value (5 bars) | 0.08 | 0.12 | 0.24 | 0.30 | 0.60 | 1.80 |
| 4 bars | 0.10 | 0.15 | 0.30 | 0.37 | 0.75 | 2.25 |
| 3 bars | 0.13 | 0.20 | 0.40 | 0.50 | 1.00 | 3.00 |
| 2 bars | 0.20 | 0.30 | 0.60 | 0.75 | 1.50 | 4.50 |
| 1 bar | 0.40 | 0.60 | 1.20 | 1.50 | 3.00 | 9.00 |

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `bars`, `tiles`, `values` (the six values for your bar count), `board` (the value of all 30 tiles), `picked` (your tiles' values), `multiplier` (their sum), `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. The payout is `floor(net x multiplier)`. A multiplier below 1 returns part of the net stake.

Default return of the net stake: 96.70% (1, 2 or 5 bars), 96.29% (3 bars), 96.54% (4 bars). These are defaults; the rules endpoint (`byBars` with `values` and `rtpPercent`) is authoritative and `returnToPlayer` shows the return after commission.

## Max win
The quote refuses a stake whose best case (every picked tile at the top value, 9x in total at defaults) would exceed the max win per round or `limits.maxWinPerBetCents` (default 500,000 cents).

## Errors
- `INVALID_OPTIONS`: wrong number of tiles, a repeated or out-of-range tile, `bars` not matching, or an extra field.
- `MAX_WIN_EXCEEDED`: lower the stake.

## Example quote body
```json
{ "game": "bars", "mode": "solo", "stakeCents": 1000, "options": { "tiles": [0, 7, 14] } }
```
