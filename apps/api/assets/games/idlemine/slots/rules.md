# Classic Fruits: official rules

## Mode and stake
Game id `slots`. Mode `solo` only (you against the house); there are no rooms and no computer opponent. Pure chance. Default stake range 1000-10000 cents; the live range for your currency is in `GET /capabilities`. The stake is the total bet: there is no line or bet-per-line choice.

## Options and actions
`options` must be empty:
```json
{}
```
There are no actions. The match is spun and settled as soon as it starts; `legalActions` is empty. Posting an action is refused. Any field inside `options` gives `INVALID_OPTIONS`.

Quote body example:
```json
{"game":"slots","mode":"solo","stakeCents":1000,"options":{}}
```

## Reels and lines
3 reels x 3 rows. Each reel stops at a uniform position on its own 16-symbol strip (one draw of the committed stream per reel); the visible rows are the stop and the two below it, wrapping. Symbols per strip: CHERRY 3, LEMON 5, ORANGE 4, BELL 2, BAR 1, SEVEN 1 on every reel (the order differs).

Five fixed paylines, written as the row used on reels 1-3 (0 = top): Middle [1,1,1], Top [0,0,0], Bottom [2,2,2], Diagonal down [0,1,2], Diagonal up [2,1,0]. A line pays only for three identical symbols. There is no wild, scatter or free spin.

## Payout (defaults; the rules endpoint is authoritative)
Each winning line pays its table value x net stake / 5:

| three of | table value | x net stake per line |
|---|---|---|
| CHERRY | 9 | 1.8 |
| LEMON | 11 | 2.2 |
| ORANGE | 20 | 4 |
| BELL | 50 | 10 |
| BAR | 120 | 24 |
| SEVEN | 280 | 56 |

Line wins add up, include the pay scale (default 1), and are capped at 100x the net stake (default `maxWin`). Net stake = stake minus commission (`terms.commissionPercent`; the commission is rounded up to the cent). Payout = net stake x total multiple, rounded down to the cent.

Default return: 90.28% of the net stake (exact), 81.25% of the stake at an example 10% commission. The house edge is real: expected value is negative.

## Observation
`phase` ("done"), `machine`, `title`, `rows`, `reels`, `paylines`, `paylineNames`, `wild` (null), `scatter` (null), `spins`, `freeSpins` (0), `multiplier`, `rawMultiplier`, `capped`, `payScale`, `maxWin`, `won`.
`spins[0]` has `free`, `stops`, `grid` (indexed `grid[reel][row]`), `wins` (each `line` 0-4, `symbol`, `count`, `mult` = table value before pay scale and before the divide by 5), `scatters`, `scatterMult`, `mult`. `multiplier` is the total multiple of the net stake.

## Timing and errors
No decision timer, so there are no missed turns. The quote refuses a stake whose capped win (100x net stake by default) would exceed the max win per round (`MAX_WIN_EXCEEDED`); lower the stake.
