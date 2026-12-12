# Keno Classic: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one draw. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "risk": "high", "picks": [4, 9, 15, 22, 31] }
```
- `picks`: 1 to 10 different whole numbers from 1 to 40.
- `risk`: one of `limits.enabledRisks` (`low`, `medium`, `high`). By default only `high` is enabled. If omitted, the last enabled risk in the order low, medium, high is used.
- No other fields.

## The draw
10 different numbers are drawn from 1-40 with the match's committed random stream.

## Default High table (multiplier by number of hits, 0 first)
| picks | multipliers for 0, 1, 2, ... hits |
|---|---|
| 1 | 0, 3.6 |
| 2 | 0, 0, 15.6 |
| 3 | 0, 0, 0.3, 70.7 |
| 4 | 0, 0, 2.66, 7.22, 19.4 |
| 5 | 0, 0, 0.3, 7.57, 20.3, 55.1 |
| 6 | 0, 0, 0.3, 3.89, 10.4, 28.4, 76.7 |
| 7 | 0, 0, 0.1, 2, 7.98, 21.5, 58.2, 156 |
| 8 | 0, 0, 0.1, 2, 3.49, 9.4, 25.4, 68.2, 185 |
| 9 | 0, 0, 0.1, 0.4, 2, 15.4, 41.8, 112, 305, 562 |
| 10 | 0, 0, 0.1, 0.4, 2, 7.01, 19, 51.2, 138, 374, 476 |

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `risk`, `picks` (sorted), `table` (your row), `drawn`, `hits` (your numbers that were drawn), `hitCount`, `multiplier`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. The payout is `floor(net x table[hitCount])`. A multiplier below 1 returns part of the net stake.

Default High returns about 90% of the net stake (89.78% to 90.00% by pick count). The rules endpoint lists the live `tables` for each enabled risk, each row with `rtpPercent` (before commission; every row is at most 98%); `returnToPlayer` shows the return after commission.

## Errors
- `INVALID_OPTIONS`: a risk that is not enabled, a bad count, a number outside 1-40, a repeat, or an extra field.
- `MAX_WIN_EXCEEDED`: the top multiplier of your row times the net stake is above the max win per round; lower the stake.

## Example quote body
```json
{ "game": "kenoclassic", "mode": "solo", "stakeCents": 1000, "options": { "risk": "high", "picks": [4, 9, 15, 22, 31] } }
```
