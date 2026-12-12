# Kickoff: official rules

Pure chance against the house at fixed odds. A RED die and a BLUE die (1 to 6 each) are rolled. Before the roll, a CORRECT SCORE board of exact results is drawn. Both come from the committed random stream.

## Modes and stakes
- Mode: `solo` only.
- Code defaults: each position 1,000 to 10,000 cents; match stake 1,000 to 10,000 cents; max win 500,000 cents for this game (`limits.maxWinPerBetCents`), plus the platform max win per round. Read the live `limits`.

## Options
```json
{ "bets": [ { "bet": "red", "amountCents": 1000 } ] }
```
- `bet` is `red`, `blue`, `draw` or `score`. `red` and `blue` can never be in the same slip.
- Up to 50 entries; amounts on one position are added and the per-position limits apply to the total.
- `stakeCents` = the sum of the amounts.

## Positions
| bet | wins when | chance | default multiplier |
|---|---|---|---|
| `red` | RED die higher | 15/36 | 2.3 |
| `blue` | BLUE die higher | 15/36 | 2.3 |
| `draw` | dice equal | 6/36 | 5.8 |
| `score` | the rolled result is on the board | depends on board size | the tier of that score |

## The Correct Score board
- 2 to 8 different red-blue results, each of the 36 equally likely to appear. You do not choose them.
- Each gets a tier by weight (default multiplier : weight): 2:30, 3:22, 5:16, 7:12, 10:8, 15:5, 20:3, 30:2, 50:2.
- If a board's multipliers add up to more than 90, the largest is lowered one tier at a time until it does not.
- `score` pays the multiplier of the matching board score, whichever side won.
- The board is drawn at match start, so you see it only in the result.

## Actions
None; an action is refused (`ILLEGAL_ACTION`).

## Observation
| field | meaning |
|---|---|
| `phase` | `done` |
| `red`, `blue` | the dice |
| `outcome` | `red`, `blue` or `draw` |
| `scores` | the board: `{ red, blue, multiplier }` entries |
| `hit` | the matching board entry, or null |
| `multipliers` | `red`, `blue`, `draw` multipliers |
| `bets` | `bet`, `amountCents`, `returns` (multiplier applied, 0 = lost) |
| `legalActions` | `[]` |

## Settlement
- The commission comes off the whole stake; the net is split over the positions in proportion; each winning position pays floor(its part x its multiplier).
- `match.result` shows a win only when the multiplied amounts (before the commission) exceed the stake, so compare `payoutCents` with `stakeCents` yourself.
- Return of the net stake (before commission), defaults: red / blue 95.83%, draw 96.67%, correct score 90.62%. A mix returns the chip-weighted average. Multiply by (1 - commission) for the return of the stake. Expected value is negative.
- The operator can change multipliers and the board settings; read the rules endpoint.

## Errors
`INVALID_OPTIONS`: unknown bet or field, red with blue, bad amount, position total outside limits. `STAKE_MISMATCH`: stake differs from the sum. `MAX_WIN_EXCEEDED`: the best case (winning side or draw, plus the top score tier) is above the max win.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "kickoff", "mode": "solo", "stakeCents": 2000, "options": { "bets": [
  { "bet": "red", "amountCents": 1000 }, { "bet": "draw", "amountCents": 1000 }
] } }
```
