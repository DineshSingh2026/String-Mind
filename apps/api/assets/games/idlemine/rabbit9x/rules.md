# Rabbit 9X: official rules

Pure chance against the house at fixed odds. A rabbit enters one of ten burrows (0 to 9), each with equal chance, drawn from the committed random stream.

## Modes and stakes
- Mode: `solo` only.
- Bet on one or more burrows. `stakeCents` = the sum of the amounts.
- Code defaults: each burrow 1,000 to 50,000 cents; match stake 1,000 to 500,000 cents. Live values are on the rules endpoint (`limits`) and `capabilities`.

## Options
```json
{ "bets": [ { "burrow": 3, "amountCents": 1000 }, { "burrow": 7, "amountCents": 1000 } ] }
```
- `burrow` is an integer 0 to 9 (a number, not a string).
- `amountCents` is a positive integer.
- At most 50 entries. Entries on the same burrow are added together, and the per-burrow limits apply to that total.
- No other fields.

## Actions
None. The round is settled when the match starts; an action is refused (`ILLEGAL_ACTION`).

## Observation
| field | meaning |
|---|---|
| `phase` | `done` |
| `burrow` | the burrow the rabbit entered |
| `multiplier` | win multiplier |
| `bets` | one entry per burrow: `burrow`, `amountCents`, `won` |
| `legalActions` | `[]` |

## Settlement
- Net = stake - ceil(stake x commission% / 100), split over the burrows in proportion to their amounts.
- The winning burrow pays floor(its net part x multiplier), default 9, which includes the net part itself. All other burrows pay 0.
- Return: multiplier / 10 = 90% of the net stake (before commission) by default; multiply by (1 - commission): 81% at 10%. Expected value is negative.
- The operator can change the multiplier; read the rules endpoint (`returnToPlayer`).

## Errors
`INVALID_OPTIONS`: burrow not 0 to 9, bad amount, burrow total outside the limits, empty list, more than 50 entries. `STAKE_MISMATCH`: stake differs from the sum. `MAX_WIN_EXCEEDED`: the best burrow would pay above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "rabbit9x", "mode": "solo", "stakeCents": 3000, "options": { "bets": [
  { "burrow": 1, "amountCents": 1000 }, { "burrow": 4, "amountCents": 1000 }, { "burrow": 8, "amountCents": 1000 }
] } }
```
