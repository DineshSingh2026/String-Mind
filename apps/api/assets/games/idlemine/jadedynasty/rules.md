# Jade Dynasty: official rules

## Mode and stake
Game id `jadedynasty`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; check `GET /capabilities`. The stake is the total bet over 10 fixed lines.

## Options and actions
```json
{}
```
No options, no actions. The paid spin, free spins and Koi Treasure are all played when the match starts. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"jadedynasty","mode":"solo","stakeCents":1000,"options":{}}
```

## Reels and lines
5 reels x 3 rows, 64-symbol strips; free spins use different strips. Lines (row on reels 1-5, 0 = top): [1,1,1,1,1], [0,0,0,0,0], [2,2,2,2,2], [0,1,2,1,0], [2,1,0,1,2], [0,0,1,2,2], [2,2,1,0,0], [1,0,0,0,1], [1,2,2,2,1], [0,1,1,1,2].

A line needs 3, 4 or 5 matching regular symbols from reel 1; only the best pay per line counts. Wild (Azure Dragon, grid key "wild") substitutes for regular symbols. A Jade General ("general") on reels 2-4 turns its whole reel wild, which also covers any scatter, Koi or Phoenix on that reel.

## Line pays (defaults, table value x pay multiplier 4)
Line pay = value x net stake / 10.

| symbol | 3 | 4 | 5 |
|---|---|---|---|
| pendant | 40 | 80 | 200 |
| lantern | 32 | 60 | 160 |
| coin | 24 | 48 | 120 |
| bamboo | 16 | 32 | 80 |
| fan | 12 | 24 | 60 |
| cloud | 8 | 16 | 40 |
| A, K | 8 | 16 | 32 |
| Q, J | 8 | 12 | 24 |
| 10, 9 | 4 | 8 | 16 |

## Features
- Free spins: 3 / 4 / 5 or more Jade Emperor scatters anywhere on the paid spin award 5 / 7 / 10. They retrigger the same way, up to 30 free spins in total. Scatter cash pays are 0 by default.
- Phoenix (free spins only): each visible Phoenix draws 2x / 3x / 5x (weights 60 / 30 / 10); the highest applies once to that spin's line wins.
- Koi Treasure: 3 / 4 / 5 or more Golden Koi on the paid spin give 3 / 4 / 5 collect rounds. In each, every cell without a Koi shows a coin with chance 25%; a coin is a treasure bag 20% of the time, otherwise a gold ingot. Ingot values 0.2 / 0.5 / 1 / 3x (weights 50 / 30 / 15 / 5), bag values 0.6 / 1.5 / 4 / 10x (same weights), as multiples of net stake. All are collected.

## Settlement
The whole round is capped at 200x net stake; the step that reaches the cap ends the round. Paid once, rounded down to the cent. Net stake = stake minus `terms.commissionPercent`.

Return: about 89.4% of the net stake at defaults (computed, see the Advanced level). The platform publishes simulated figures of 88.55% and 89.10%, and its `returnToPlayer` uses an upper bound of 92.05% (82.84% of stake at an example 10% commission). In every case expected value is negative.

## Observation
`phase`, `title`, `rows`, `reels`, `paylines`, `steps`, `freeSpins`, `retriggers`, `multiplier`, `totalMilli` (thousandths of net stake), `capped`, `maxWinMultiple`, `payMultiplier`, `won`.
Each step: `index`, `mode` ("base" or "free"), `stops`, `initialGrid`, `grid` (after expansion, `grid[reel][row]`), `expansions`, `lines` (`line` 1-10, `symbol`, `count`, `pay` before the pay multiplier, `milli`, `positions` as [reel,row]), `lineMilli`, `phoenix`, `multiplier`, `lineWinMilli`, `scatterCount`, `scatterPositions`, `awardedSpins`, `koi`, `koiMilli`, `scatterMilli`, `stepMilli`, `creditedMilli`, `capped`.

## Timing and errors
No decision timer. The quote refuses a stake whose capped win (200x net stake) would exceed the max win per round (`MAX_WIN_EXCEEDED`).
