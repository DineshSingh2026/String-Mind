# European Roulette: official rules

Pure chance against the house at fixed odds. A single-zero wheel with 37 pockets (`0` and `1` to `36`; no `00`, no basket bet). One spin per match from the committed random stream.

## Modes and stakes
- Mode: `solo` only.
- Up to 40 bets per spin (code default); `stakeCents` = the sum of the amounts.
- Code defaults: each bet 100 to 100,000 cents, match stake 100 to 500,000 cents. Live values are on the rules endpoint and `capabilities`.

## Options
```json
{ "bets": [
  { "type": "straight", "numbers": ["17"], "amountCents": 100 },
  { "type": "split", "numbers": ["17", "20"], "amountCents": 100 },
  { "type": "red", "amountCents": 100 },
  { "type": "dozen", "selection": "first", "amountCents": 100 }
] }
```

| type | field | numbers covered | default odds (to 1) |
|---|---|---|---|
| `straight` | `numbers` | 1 | 35 |
| `split` | `numbers` | 2 | 17 |
| `street` | `numbers` | 3 | 11 |
| `corner` | `numbers` | 4 | 8 |
| `line` | `numbers` | 6 | 5 |
| `column` | `selection` `"1"` `"2"` `"3"` | 12 | 2 |
| `dozen` | `selection` `"first"` `"second"` `"third"` | 12 | 2 |
| `red`, `black`, `even`, `odd`, `low`, `high` | none | 18 | 1 |

### Inside bets must be real table shapes
- `split`: n and n+1 in the same row of three, or n and n+3; or 0-1, 0-2, 0-3.
- `street`: a row 3k+1, 3k+2, 3k+3; or 0-1-2, 0-2-3.
- `corner`: n, n+1, n+3, n+4 (a square); or 0-1-2-3.
- `line`: two adjacent rows (six consecutive numbers starting at 1, 4, 7 ... 31).
- List each pocket once.

Red: 1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36. `0` loses every outside bet.

## Actions
None; an action is refused (`ILLEGAL_ACTION`).

## Observation
`phase` (`done`), `pocket`, `color` (`red`, `black`, `green`), `bets` (each `type`, `selection` where used, `numbers`, `amountCents`, `odds`, `won`), `legalActions: []`.

## Settlement
- Net = stake - ceil(stake x commission% / 100), split over the bets in proportion to their amounts.
- A winning bet pays floor(its net part x (odds + 1)).
- `match.result` marks a win when any bet won, even if you got back less than you staked.
- With default odds every bet returns 97.30% (36/37) of the net stake; multiply by (1 - commission) for the return of the stake. Expected value is negative.
- The operator can change the odds. Read them in the rules endpoint text, with `returnToPlayer`.

## Errors
`INVALID_OPTIONS`: unknown type or field, an inside bet that is not a table shape, wrong count, bad selection, amount outside limits, too many bets. `STAKE_MISMATCH`: stake differs from the sum. `MAX_WIN_EXCEEDED`: best pocket above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "europeanroulette", "mode": "solo", "stakeCents": 200, "options": { "bets": [
  { "type": "corner", "numbers": ["1", "2", "4", "5"], "amountCents": 100 },
  { "type": "even", "amountCents": 100 }
] } }
```
