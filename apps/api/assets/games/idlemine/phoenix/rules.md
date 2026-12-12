# Fortune Phoenix: official rules

## Mode and stake
Game id `phoenix`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; check `GET /capabilities`.

## Options and actions
```json
{"extraBet": 0}
```
`extraBet` is 0 (Normal Bet, the default; `options: {}` is the same), 1 (Extra Bet 1) or 2 (Extra Bet 2). 1 and 2 work only if the admin switched them on; both are off by default. Check `limits.extraBets` in the rules endpoint. Another value, a switched-off one or an unknown field gives `INVALID_OPTIONS`. There are no actions.

Quote body example:
```json
{"game":"phoenix","mode":"solo","stakeCents":1000,"options":{"extraBet":0}}
```

## Wager and base bet
`stakeCents` is the whole wager. Net base bet = net stake / factor, where the factor is 1 (normal), 1.5 (Extra 1) or 8 (Extra 2), and net stake = stake minus `terms.commissionPercent`.

## Spin
3 reels x 3 rows, 30-stop strips, five lines (middle, top, bottom, two diagonals), three of a kind only. WILD and NUDGE WILD substitute for J, Q, K, A, LOTUS, SAPPHIRE, RUBY, MEDALLION. CRYSTAL pays only as three CRYSTALs. NUDGE WILD ("EX_NUDGE_WILD") appears on reel 2 only.

Line units (default pay scale 1): J 1, Q 2, K 3, A 4, LOTUS 7, SAPPHIRE 9, RUBY 11, MEDALLION 15, WILD 18, NUDGE WILD 18, CRYSTAL 10. Line share = sum of line units / 5.

## Multiplier reel
- A multiplier from the mode's pool (1x to 500x, weighted) is drawn.
- Extra 1 removes 1x and 2x; Extra 2 removes 1x, 2x, 3x, 5x and 10x.
- NUDGE: with a NUDGE WILD anywhere on a winning grid, the multiplier is replaced by the sum of grabbed multipliers. The number of grabs is random: 2-50 in Normal, 2-500 in Extra 1, 5-500 in Extra 2.
- Gift of Phoenix: on 4% of winning spins one of five effects may raise the multiplier (better odds of high values, replace with a higher one or NUDGE, step up, respin higher, replace with a larger tier).

## Settlement
Round multiplier = line share x multiplier (0 with no winning line), rounded to 0.01, at most 25,000x. Payout = floor(net base bet x round multiplier), at most `terms.maxWinCents`. The round is capped; the stake is not refused for the cap.

Platform return figures (simulated): about 96.8% normal, 97.5% Extra 1, 97.7% Extra 2 of the net stake, times the pay scale. The exact computation in the Advanced level gives slightly less. Expected value is negative.

## Observation
`phase`, `extraBet`, `betMode`, `betFactor`, `payScale`, `grid` (`grid[reel][row]`), `lines` (`line` 0-4, `rows`, `symbol`, `pay`), `lineShare`, `reel` (five positions, index 2 is the centre; the centre shows "EX_NUDGE" after a NUDGE), `activeMultiplier`, `nudge` (null or `source`, `grabCount`, `grabs`, `total`), `gift` (null or `effect`, `applied`, `from`, `to`), `roundMultiplier` (multiple of the net base bet), `capped`, `maxWinMultiplier`.

## Timing
One spin per match, no decision timer.
