# Crystal Miner: official rules

## Mode and stake
Game id `crystalminer`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; check `GET /capabilities`.

## Options and actions
```json
{}
```
No options, no actions. One match is one whole round, free spins included, played at start. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"crystalminer","mode":"solo","stakeCents":1000,"options":{}}
```

## Round
A new field of 5 columns x 7 rows of blocks (row 0 at the top) is drawn, with one chest per row whose multiplier is set at the start. Then a paid spin is made on 5 reels x 3 rows. If it shows 3 or more Scatters, 4 free spins follow on the same field, with no extra stake and no retrigger.

Each pickaxe on reel N strikes column N at the topmost remaining block it is strong enough for. Pickaxes act row by row, left to right. Gem symbols are fillers and pay nothing.

| pickaxe | damage | power | strikes per round |
|---|---|---|---|
| wooden_pickaxe | 1 | 1 | 12 |
| stone_pickaxe | 2 | 2 | 14 |
| golden_pickaxe | 3 | 3 | 16 |
| enchanted_pickaxe | 4 | 4 | 24 |

| block | durability | power needed | reward (x net stake) |
|---|---|---|---|
| dirt | 1 | 1 | 0.53 |
| stone | 2 | 1 | 1.05 |
| red_ore | 3 | 2 | 2.73 |
| gold_ore | 4 | 2 | 5.47 |
| diamond_ore | 5 | 3 | 11.87 |
| obsidian | 8 | 4 | 27.33 |

A block pays only when destroyed. Clearing all 5 blocks of a row opens its chest (x2 to x8).

## Settlement
Win = sum of destroyed block rewards x product of opened chests (product at most 20), capped at 100x net stake (default). Payout = floor(net stake x win). Net stake = stake minus `terms.commissionPercent`.

Return: about 89.5% of the net stake (simulated), about 80.6% of the stake at an example 10% commission; the platform's guard figure is 89.7%. Expected value is negative.

## Observation
`phase`, `spins`, `field`, `chests`, `freeSpins`, `blockMilli`, `chestProduct`, `multiplier`, `capped`, `maxWinMultiple`.
- `spins[]`: `index`, `mode` ("base" or "free"), `grid` (`grid[reel][row]`), `scatterCount`, `bonusTriggered`, `strikes[]` (`reel`, `symbol`, `result`, `target` block id such as "r2c3" or null, `damage`, `destroyed`, `rewardMilli`, `chest`).
- `field[]`: `row`, `col`, `type`, `durability`, `max`, `destroyed`, `rewardMilli`. `chests[]`: `row`, `multiplier`, `claimed`.
Values ending in Milli are thousandths of the net stake.

## Timing and errors
No decision timer. The quote refuses a stake whose 100x net win would exceed the max win per round (`MAX_WIN_EXCEEDED`).
