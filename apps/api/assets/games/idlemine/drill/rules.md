# Drill: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one round. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "targetMultiplier": 2, "drill": 0 }
```
- `targetMultiplier`: a number from 1.01 to the maximum target (default 1000), with at most 2 decimals.
- `drill`: the integer 0 (Diamond Drill), 1 (Gold Drill) or 2 (Emerald Drill). Required. It is cosmetic.

## The draw
Three outcomes are drawn, one per drill (0, 1, 2 in that order). Each is `max(1, (1 - edge) / (1 - u))` rounded down to the cent, with u uniform in [0, 1) from the committed stream and a default house edge of 5%. The three draws are independent and identically distributed, so the drill you pick changes neither the chance nor the payout.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `targetMultiplier`, `drill`, `drillName`, `pays`, `drills` (each with `id`, `name`, `outcome`, `selected`), `outcome` (of your drill), `won`, `winChance`, `houseEdgePercent`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. If your drill's `outcome >= targetMultiplier`, the payout is `floor(net x pays)`; otherwise 0.
`pays` is the target in the default `target` payout mode. The operator can switch to a `fixed` mode, where `pays = min(target, payoutFixed)`. Read `limits.payoutMode` and `limits.payoutFixed`.

Chance of a win = `(1 - edge) / target`; default return 95% of the net stake at every target (in target mode). The rules endpoint (`limits`: `minTarget`, `maxTarget`, `houseEdgePercent`) is authoritative; `returnToPlayer` shows the return after commission.

## Errors
- `INVALID_OPTIONS`: target missing, not a number, more than 2 decimals or out of range; `drill` not 0, 1 or 2; or an extra field.
- `MAX_WIN_EXCEEDED`: `floor(net x pays)` would be above the max win per round.

## Example quote body
```json
{ "game": "drill", "mode": "solo", "stakeCents": 1000, "options": { "targetMultiplier": 2, "drill": 1 } }
```
