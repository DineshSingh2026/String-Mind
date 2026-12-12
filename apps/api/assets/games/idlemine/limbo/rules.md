# Limbo: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one result. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "targetMultiplier": 2 }
```
A number from 1.01 to the maximum multiplier (default 100), rounded to the nearest cent. No other fields.

## The result
With u = one 32-bit value of the committed stream divided by 4294967295, and a house edge (default 1%):
`result = max(1, (1 - edge) / u)`, rounded down to the cent and capped at the maximum multiplier (a zero value gives 1).
The chance that `result >= target` is `(1 - edge) / target`.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `targetMultiplier`, `resultMultiplier`, `won`, `winChance`, `houseEdgePercent`, `maxMultiplier`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. If `result >= target` the payout is `floor(net x target)`; otherwise 0. The payout uses your target, not the drawn result.

Defaults: return 99% of the net stake at every target. Read `limits.minTarget`, `limits.maxMultiplier` and `limits.houseEdgePercent` from the rules endpoint; `returnToPlayer` shows the return after commission.

## Errors
- `INVALID_OPTIONS`: target missing, not a number, outside 1.01 to the maximum, or an extra field.
- `MAX_WIN_EXCEEDED`: `floor(net x target)` would be above the max win per round; lower the stake or the target.

## Example quote body
```json
{ "game": "limbo", "mode": "solo", "stakeCents": 1000, "options": { "targetMultiplier": 2 } }
```
