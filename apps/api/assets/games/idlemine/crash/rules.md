# Crash: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one round. Default stake range 100-100000 cents; the live range is in `capabilities`.

## Options
```json
{ "cashoutAt": 2 }
```
`cashoutAt` is your automatic cash-out target: from 1.01 to the maximum multiplier (default 1000), floored to the cent. No other fields.

## Auto cash-out only
There is no shared live round, no rising curve to watch and no manual cash-out. You fix the target before the round.

## The crash point
`floor((100 - edge) / (1 - r)) / 100`, at least 1.00x and at most the maximum multiplier, where r is a 52-bit value of the committed stream divided by 2^52 and edge is the house edge in percent (default 10). The chance that the crash point is at least t is `(1 - edge/100) / t`. At the default edge the chance of a 1.00x crash is 10.89%.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `cashoutAt`, `crashPoint`, `won`, `winChance`, `houseEdgePercent`, `maxMultiplier`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. If `crashPoint >= cashoutAt` the payout is `floor(net x cashoutAt)`; otherwise 0.

Defaults: return 90% of the net stake at every target, before commission. Read `limits` (`minCashoutAt`, `maxMultiplier`, `houseEdgePercent`, `maxWinPerBetCents`) from the rules endpoint; `returnToPlayer` shows the return after commission.

## Max win
The game has its own limit, `maxWinPerBetCents` (default 5,000,000 cents), next to the global max win per round. A quote whose win would be above either is refused.

## Errors
- `INVALID_OPTIONS`: `cashoutAt` missing, not a number, outside the range after flooring, or an extra field.
- `MAX_WIN_EXCEEDED`: lower the stake or the target.

## Example quote body
```json
{ "game": "crash", "mode": "solo", "stakeCents": 1000, "options": { "cashoutAt": 2 } }
```
