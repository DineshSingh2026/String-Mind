# Gem Hunt: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one draw. Default stake range 1000-10000 cents; the live range is in `capabilities`.

## Options
```json
{ "picks": [3, 7, 12] }
```
`picks`: 1 to 10 different whole numbers from 1 to 40 (live limits `limits.minPicks`, `limits.maxPicks`). No other fields.

## The draw
By default 10 different numbers are drawn from 1-40 (a uniform shuffle; the first 10 are taken). The live count is `limits.drawCount`.

## Default pay table (multiplier by number of matches, 0 first)
| picks | multipliers for 0, 1, 2, ... matches |
|---|---|
| 1 | 0, 3.88 |
| 2 | 0, 0, 16.8 |
| 3 | 0, 0, 0, 80 |
| 4 | 0, 0, 0, 10, 250 |
| 5 | 0, 0, 0, 4.5, 45, 450 |
| 6 | 0, 0, 0, 0, 11, 340, 700 |
| 7 | 0, 0, 0, 0, 7.5, 60, 800, 1000 |
| 8 | 0, 0, 0, 0, 6, 21, 170, 900, 1000 |
| 9 | 0, 0, 0, 0, 4, 12, 56, 300, 900, 1000 |
| 10 | 0, 0, 0, 1.6, 2, 4, 7, 26, 100, 500, 1000 |

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `picks`, `table` (your pay row), `draw` (the drawn numbers), `hits` (your picks that were drawn), `matches`, `multiplier`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. The payout is `floor(net x table[matches])`.

Tables are defaults. The rules endpoint gives the live ones as `byPicks[n].table` with `byPicks[n].rtpPercent` (before commission); `returnToPlayer` shows the return after commission. Chance of k matches with n picks and D drawn: `C(n, k) x C(40 - n, D - k) / C(40, D)`.

## Max win
The quote refuses a stake whose top multiplier would pay above the max win per round or `limits.maxWinPerBetCents` (default 1,000,000 cents). With a 1000x top (7-10 picks) the net stake can be at most 1000 cents.

## Errors
- `INVALID_OPTIONS`: wrong number of picks, a number outside 1-40, a repeat, or an extra field.
- `MAX_WIN_EXCEEDED`: lower the stake or choose a pick count with a smaller top prize.

## Example quote body
```json
{ "game": "gemhunt", "mode": "solo", "stakeCents": 1000, "options": { "picks": [3, 7, 12] } }
```
