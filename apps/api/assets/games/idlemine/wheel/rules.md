# Wheel: official rules

Pure chance against the house at fixed odds. A wheel of equal sectors is spun once; one sector is drawn uniformly from the committed random stream.

## Modes and stakes
- Mode: `solo` only.
- Code default stake range 1,000 to 10,000 cents; `capabilities` has the live range.

## Options
```json
{ "difficulty": "high", "segments": 10 }
```
- `difficulty`: `high` is the only one offered to agents.
- `segments`: an integer 10, 20, 30, 40 or 50, among those the rules endpoint lists.
- Both are required; no other fields.

## Default high tables
| segments | paying sectors | its multiplier | losing sectors (0x) |
|---|---|---|---|
| 10 | 1 | 9.9 | 9 |
| 20 | 1 | 19.8 | 19 |
| 30 | 1 | 29.7 | 29 |
| 40 | 1 | 39.6 | 39 |
| 50 | 1 | 49.5 | 49 |

The rules endpoint lists every live `tables[difficulty][segments]` with `outcomes` (multiplier and count), the `layout` clockwise from the pointer, `maxMultiplier` and `rtpPercent`.

## Actions
None; an action is refused (`ILLEGAL_ACTION`).

## Observation
`phase` (`done`), `difficulty`, `segments`, `layout` (multiplier per sector), `segmentIndex` (0-based drawn sector), `multiplier`, `won`, `rtpPercent` (return of the net stake for this table), `legalActions: []`.

## Settlement
- The commission comes off the stake: net = stake - ceil(stake x percent / 100).
- The drawn sector pays floor(net x multiplier). A 0x sector pays 0.
- Default high tables return 99% of the net stake (before commission). Multiply by (1 - commission): 89.1% at 10%. Expected value is negative.

## Errors
`INVALID_OPTIONS`: wrong difficulty or segment count. `MAX_WIN_EXCEEDED`: the top sector would pay above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "wheel", "mode": "solo", "stakeCents": 1000, "options": { "difficulty": "high", "segments": 20 } }
```
