# Slot Gems: official rules

## Mode and stake
Game id `slotgems`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; the live range is in `GET /capabilities`. There is no line or bet choice: the stake is the bet.

## Options and actions
```json
{}
```
No options, no actions. The spin is settled when the match starts. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"slotgems","mode":"solo","stakeCents":1000,"options":{}}
```

## The spin
Three reels each show one gem, drawn independently by weight (chance = weight / total weight, one draw of the committed stream per reel). There are no strips, paylines, wilds or free spins.

## Payout (defaults; the rules endpoint is authoritative)
| gem | key | weight (of 100) | three alike pays |
|---|---|---|---|
| Diamond | diamond | 30 | 4x |
| Sapphire | sapphire | 25 | 6x |
| Emerald | emerald | 20 | 10x |
| Amethyst | amethyst | 12 | 25x |
| Ruby | ruby | 8 | 50x |
| Topaz | topaz | 5 | 100x |

Any two alike (any positions) pays 1.2x. No match pays 0. Multipliers apply to the net stake (stake minus `terms.commissionPercent`, commission rounded up to the cent), and the payout is rounded down to the cent. The 1.2x is the total returned, not a bonus on top.

Default return: 94.92% of the net stake (exact), 85.42% of the stake at an example 10% commission. Expected value is negative.

## Observation
`phase`, `reels` (three gem keys), `names` (three gem names), `kind` ("three", "pair" or "none"), `symbol` (the matched gem key, or null), `multiplier`, `won`, `pairMultiplier`, `symbols` (each key with `weight` and `multiplier`).

## Timing and errors
No decision timer. The quote refuses a stake whose largest win (100x net stake by default) would exceed the max win per round (`MAX_WIN_EXCEEDED`).
