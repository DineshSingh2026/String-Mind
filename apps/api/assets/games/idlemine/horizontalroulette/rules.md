# Horizontal Roulette: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one spin. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "choice": "red" }
```
`choice` is `"red"`, `"black"` or `"green"`. One colour per match; no other fields are accepted.

## The strip
15 tiles in this order: `0, 11, 5, 10, 6, 9, 7, 8, 1, 14, 2, 13, 3, 12, 4`. Tile 0 is green (1 tile), 1-7 are red (7 tiles), 8-14 are black (7 tiles). One tile is drawn uniformly from the match's committed random stream.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `choice`, `slot` (position 0-14 on the strip), `number` (the tile), `color`, `won`, `multiplier`, `strip`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. If `color` equals your `choice`, the payout is `floor(net x multiplier)`; otherwise 0.

| choice | tiles | chance | default multiplier | default return of net |
|---|---|---|---|---|
| red | 7 | 7/15 | 2 | 93.33% |
| black | 7 | 7/15 | 2 | 93.33% |
| green | 1 | 1/15 | 14 | 93.33% |

These are defaults. The operator can change each multiplier; the rules endpoint (`limits.multipliers`) is authoritative and `returnToPlayer` shows the return of your stake after commission.

## Errors
- `INVALID_OPTIONS`: `choice` missing or not one of the three colours, or an extra field.
- `MAX_WIN_EXCEEDED`: the winning payout would be above the max win per round; lower the stake.

## Example quote body
```json
{ "game": "horizontalroulette", "mode": "solo", "stakeCents": 1000, "options": { "choice": "red" } }
```
