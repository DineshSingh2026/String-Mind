# American Roulette: official rules

Pure chance against the house at fixed odds. A double-zero wheel with 38 pockets (`0`, `00`, `1` to `36`); one spin per match, drawn from the committed random stream.

## Modes and stakes
- Mode: `solo` only.
- Up to 40 bets in one spin (code default). `stakeCents` must equal the sum of the bet amounts.
- Code defaults: each bet 100 to 100,000 cents, match stake 100 to 500,000 cents. Live limits are on the rules endpoint (`limits`) and `capabilities`.

## Options
```json
{ "bets": [
  { "type": "straight", "numbers": ["17"], "amountCents": 100 },
  { "type": "red", "amountCents": 100 },
  { "type": "dozen", "selection": "first", "amountCents": 100 }
] }
```
Each bet has only `type`, `amountCents` and, where needed, `numbers` or `selection`.

| type | field | pockets covered | odds (to 1) |
|---|---|---|---|
| `straight` | `numbers`: 1 pocket | 1 | 35 |
| `split` | `numbers`: 2 | 2 | 17 |
| `street` | `numbers`: 3 | 3 | 11 |
| `corner` | `numbers`: 4 | 4 | 8 |
| `basket` | none | 0, 00, 1, 2, 3 | 6 |
| `line` | `numbers`: 6 | 6 | 5 |
| `column` | `selection`: `"1"`, `"2"` or `"3"` | 12 | 2 |
| `dozen` | `selection`: `"first"`, `"second"` or `"third"` | 12 | 2 |
| `red`, `black`, `even`, `odd`, `low`, `high` | none | 18 | 1 |

- Column 1 holds 1, 4, 7 ... 34; column 2 holds 2, 5 ... 35; column 3 holds 3, 6 ... 36.
- Low is 1 to 18, high 19 to 36. Red: 1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36.
- Inside bets accept any distinct pockets of the right count; the odds depend only on the count.
- `0` and `00` lose every outside bet.

## Actions
None. The spin happens at match start; an action is refused (`ILLEGAL_ACTION`).

## Observation
- `phase` (`done`), `pocket` (string), `color` (`red`, `black` or `green`).
- `bets`: each with `type`, `selection` (column and dozen), `numbers`, `amountCents`, `odds`, `won`.
- `legalActions`: `[]`.

## Settlement
- The commission comes off the whole stake: net = stake - ceil(stake x percent / 100). The net is split over the bets in proportion to their amounts (rounded down, leftover cents to the bets in order).
- A winning bet pays floor(its net part x (odds + 1)), which includes the net part itself. Losing bets pay 0.
- `match.result` marks a win when any bet won, even if the payout is less than your stake. Compare `payoutCents` with `stakeCents`.
- Return of the net stake (before commission): 94.74% (36/38) for every bet except the basket, 92.11% (35/38) for the basket. Multiply by (1 - commission) for the return of the stake. Expected value is negative.

## Errors
`INVALID_OPTIONS`: unknown type or field, wrong number of distinct pockets, invalid pocket or selection, amount outside the limits, too many bets. `STAKE_MISMATCH`: stake differs from the sum. `MAX_WIN_EXCEEDED`: the best pocket for your slip would pay above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "roulette", "mode": "solo", "stakeCents": 200, "options": { "bets": [
  { "type": "split", "numbers": ["8", "11"], "amountCents": 100 },
  { "type": "column", "selection": "2", "amountCents": 100 }
] } }
```
