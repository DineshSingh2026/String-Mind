# Hash Dice: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one roll. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "prediction": "low", "threshold": 49000 }
```
- `prediction`: `"low"` (wins when result < threshold) or `"high"` (wins when result >= threshold). `"under"` and `"over"` are accepted as the same two.
- `threshold`: a whole number 1-99999.
- Winning outcomes: `threshold` for low, `100000 - threshold` for high. This count must be inside the allowed range (default 19600-97000, that is 19.6% to 97%).

## The result
One whole number 0-99999, all equally likely, from the match's committed random stream (32-bit values of 4,294,900,000 or more are skipped; the result is the value modulo 100,000).

## Multiplier
`RTP% / chance`, rounded DOWN to 4 decimals, where chance = winning outcomes / 100000. In integers: `floor(RTPpercent x 100 x 100000 / count) / 10000`. Default RTP 98%. Examples: 50000 outcomes give 1.96x; 49000 give 2x; 19600 give 5x; 97000 give 1.0103x.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `prediction`, `threshold`, `winningRange` (`from`, `to`), `winningOutcomes`, `chancePercent`, `multiplier`, `rtpPercent`, `result`, `resultText` (5 digits), `won`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. A win pays `floor(net x multiplier)`; a loss pays 0.

The figures above are defaults. Read `limits` (`minWinningOutcomes`, `maxWinningOutcomes`, `rtpPercent`, `minMultiplier`, `maxMultiplier`) from the rules endpoint. `rtpPercent` is the return before commission; `returnToPlayer` is the return of your stake.

## Errors
- `INVALID_OPTIONS`: bad `prediction`, threshold not a whole number 1-99999, win chance outside the allowed range, or an extra field.
- `MAX_WIN_EXCEEDED`: the winning payout would be above the max win per round.

## Example quote body
```json
{ "game": "hashdice", "mode": "solo", "stakeCents": 1000, "options": { "prediction": "high", "threshold": 51000 } }
```
