# Alice Bob Charlie: official rules

Pure chance against the house at fixed odds. One card is drawn from a 52-card deck using the committed random stream, and you bet on which of three targets it falls to.

## Targets
| target | ranks | cards | default odds (stake included) |
|---|---|---|---|
| `alice` | A, 2, 3, 4, 5, 6 | 24 of 52 | 2.1 |
| `bob` | 7, 8, 9, 10 | 16 of 52 | 3.15 |
| `charlie` | J, Q, K | 12 of 52 | 4.2 |

## Modes and stakes
- Mode: `solo` only.
- Code defaults: each target 1,000 to 10,000 cents; match stake 1,000 to 45,000 cents. Live values are on the rules endpoint and `capabilities`.

## Options
```json
{ "bets": [ { "target": "alice", "amountCents": 1000 } ], "extraBet": false }
```
- `bets`: 1 to 50 entries; amounts on the same target are added and the per-target limits apply to the total.
- `extraBet`: optional boolean, default false.
- `stakeCents` = sum of the bets, plus the Extra Bet cost when `extraBet` is true.

## Extra Bet
- Costs a percentage of your chips (default 50%, `limits.extraCostPercent`), rounded to the cent, paid on top. Example: 1,000 in chips gives `stakeCents: 1500`.
- Each target is then upgraded independently with a chance; an upgraded target gets one of four higher odds. Default values:

| target | upgrade chance | possible odds |
|---|---|---|
| alice | 55% | 3 / 4 / 5 / 6 |
| bob | 80% | 4 / 5 / 6 / 7 |
| charlie | 90% | 5 / 6 / 7 / 8 |

- Level weights (lowest to highest): 50 / 30 / 15 / 5.
- The upgrades are drawn when the match starts; you learn them from the result. The cost itself never pays back.

## Actions
None; an action is refused (`ILLEGAL_ACTION`).

## Observation
- `phase` (`done`), `card` (rank then suit, for example `4H`, `10S`), `target`, `targetName`.
- `extraBet`, `extraCostCents`, `upgrades` (per target: 0 = none, 1 to 4 = level), `odds` (the odds that applied to each target).
- `bets`: `target`, `amountCents`, `odds`, `won`. `legalActions: []`.

## Settlement
- The commission comes off the whole stake; the net is split in proportion over the target chips and the Extra Bet cost.
- Chips on the winning target pay floor(their net part x odds). Everything else pays 0.
- Return of the net stake (before commission), default values:

| target | without Extra Bet | with Extra Bet |
|---|---|---|
| alice | 96.92% | 92.54% |
| bob | 96.92% | 90.87% |
| charlie | 96.92% | 86.08% |

Multiply by (1 - commission) for the return of the stake. Expected value is negative. The operator can change odds, chances, weights and cost.

## Errors
`INVALID_OPTIONS`: unknown target or field, bad amount, target total outside limits, `extraBet` not a boolean. `STAKE_MISMATCH`: wrong total (the error names the correct stake). `MAX_WIN_EXCEEDED`: the best possible card, including the highest upgrade, would pay above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "aaa", "mode": "solo", "stakeCents": 3000, "options": { "bets": [
  { "target": "alice", "amountCents": 1000 }, { "target": "bob", "amountCents": 1000 }
], "extraBet": true } }
```
