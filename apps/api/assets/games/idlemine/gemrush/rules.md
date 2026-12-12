# Gem Rush: official rules

## Mode and stake
Game id `gemrush`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; check `GET /capabilities` for the live range. The stake is the total bet; all 10 lines are always played.

## Options and actions
```json
{}
```
No options and no actions: the paid spin and any free spins are played when the match starts. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"gemrush","mode":"solo","stakeCents":1000,"options":{}}
```

## Reels and lines
5 reels x 3 rows. Each reel stops at a uniform position of a 15-symbol strip; the rows shown are the stop and the two below, wrapping. Symbols: RUBY, EMERALD, SAPPHIRE, TOPAZ, DIAMOND, WILD, SCATTER. Each strip has one DIAMOND, one WILD and one SCATTER.

Paylines (row on reels 1-5, 0 = top): [1,1,1,1,1], [0,0,0,0,0], [2,2,2,2,2], [0,1,2,1,0], [2,1,0,1,2], [0,0,1,2,2], [2,2,1,0,0], [1,0,0,0,1], [1,2,2,2,1], [0,1,1,1,0].

A line pays for 3, 4 or 5 matching symbols counted from reel 1. WILD substitutes for any gem; a line of only wilds pays as the best symbol. SCATTER is not substituted.

## Payout (defaults; the rules endpoint is authoritative)
Line pay = table value x net stake / 10.

| symbol | 3 | 4 | 5 |
|---|---|---|---|
| RUBY | 4 | 10 | 25 |
| EMERALD | 4 | 10 | 25 |
| SAPPHIRE | 5 | 15 | 40 |
| TOPAZ | 5 | 15 | 40 |
| DIAMOND | 10 | 50 | 200 |

Scatters are counted anywhere on the paid spin: 3 / 4 / 5 pay 2 / 5 / 20x the whole net stake and award 3 / 4 / 5 free spins. Free spins cost nothing, are played at once, pay line wins only and never retrigger.

The pay scale (default 1) multiplies every pay. The total of paid spin plus free spins is capped at 100x the net stake and paid once, rounded down to the cent. Net stake = stake minus the commission (`terms.commissionPercent`, commission rounded up to the cent).

Default return: 88.74% of the net stake (exact), 79.87% of the stake at an example 10% commission. Expected value is negative.

## Observation
`phase`, `machine`, `title`, `rows`, `reels`, `paylines`, `paylineNames` (null), `wild` ("WILD"), `scatter` ("SCATTER"), `spins`, `freeSpins`, `multiplier`, `rawMultiplier`, `capped`, `payScale`, `maxWin`, `won`.
Each entry of `spins`: `free` (boolean), `stops`, `grid` (`grid[reel][row]`), `wins` (`line` 0-9, `symbol`, `count`, `mult` = table value before pay scale and the divide by 10), `scatters`, `scatterMult` (scaled scatter pay), `mult` (that spin's multiple of net stake).

## Timing and errors
No decision timer. The quote refuses a stake whose capped win (100x net stake by default) would exceed the max win per round (`MAX_WIN_EXCEEDED`).
