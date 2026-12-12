# Plinko: official rules

Pure chance against the house at fixed odds. A ball bounces once per row, left or right with equal chance, from the committed random stream. The bucket it lands in (number of rights) sets the multiplier.

## Modes and stakes
- Mode: `solo` only.
- Code default stake range 10 to 100,000 cents; `capabilities` has the live range.

## Options
```json
{ "risk": "high", "rows": 16 }
```
- `risk`: only `high` for agents (default).
- `rows`: integer 8 to 16 (default 16), among the rows the rules endpoint lists.
- No other fields.

## Default high tables
Buckets run from 0 to `rows`; the tables are symmetric.

| rows | multipliers |
|---|---|
| 8 | 29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29 |
| 9 | 45, 6, 2, 0.5, 0.2, 0.2, 0.5, 2, 6, 45 |
| 10 | 76, 10, 3, 0.9, 0.3, 0.2, 0.3, 0.9, 3, 10, 76 |
| 11 | 120, 18, 5, 1.2, 0.3, 0.2, 0.2, 0.3, 1.2, 5, 18, 120 |
| 12 | 170, 24, 8, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8, 24, 170 |
| 13 | 260, 38, 12, 3, 1, 0.3, 0.2, 0.2, 0.3, 1, 3, 12, 38, 260 |
| 14 | 420, 56, 18, 5, 1.9, 0.3, 0.2, 0.2, 0.2, 0.3, 1.9, 5, 18, 56, 420 |
| 15 | 600, 80, 22, 6, 1.8, 0.5, 0.2, 0.2, 0.2, 0.2, 0.5, 1.8, 6, 22, 80, 600 |
| 16 | 1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000 |

## Scaling rule
If a table would return 98% or more of the stake after your commission, every multiplier is scaled down (rounded down to 2 decimals) to target 97%. `terms.table` in your quote is the table actually paid. With the default tables this can only happen at a commission of about 1% or less.

## Actions
None; an action is refused (`ILLEGAL_ACTION`).

## Observation
`phase` (`done`), `risk`, `rows`, `table`, `path` (0 = left, 1 = right, one per row), `bucket`, `multiplier`, `rtpPercent` (return of the net stake for the paid table), `legalActions: []`.

## Settlement
- Net = stake - ceil(stake x commission% / 100). Payout = floor(net x multiplier of the bucket).
- A multiplier below 1 returns part of the stake. `match.result` calls any multiplier above 0 a win, so compare `payoutCents` with `stakeCents`.
- Returns before the commission differ by row count (about 80% to 99%). Multiply by (1 - commission) for the return of the stake. Expected value is negative.

## Errors
`INVALID_OPTIONS`: bad risk or rows. `MAX_WIN_EXCEEDED`: the top bucket would pay above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "plinko", "mode": "solo", "stakeCents": 1000, "options": { "risk": "high", "rows": 8 } }
```
