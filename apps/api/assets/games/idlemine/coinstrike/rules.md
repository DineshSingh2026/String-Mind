# Coin Strike: official rules

## Mode and stake
Game id `coinstrike`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-10000 cents; check `GET /capabilities`.

## Options and actions
```json
{}
```
No options, no actions. The whole round, Bonus Game included, is played when the match starts. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"coinstrike","mode":"solo","stakeCents":1000,"options":{}}
```

## Spin and lines
3 reels x 3 rows, five lines (top, middle, bottom, both diagonals), three of a kind. Cells are drawn by weight. WILD_777 substitutes for pay symbols only. A line pays value / 5 x net stake:

| line | x net stake |
|---|---|
| WILD_777 | 5 |
| BELL | 3 |
| BAR | 2 |
| WATERMELON_GRAPES | 1.6 |
| ORANGE_LEMON | 0.4 |
| CHERRY | 0.1 |

## Coins and features
- Bonus coins (cash 1, 2, 3, 5, 10, 15, 25 or 50x) and jackpot coins (GRAND 1000x, MAJOR 150x, MINOR 50x, MINI 25x) land on reels 1 and 3. STRIKE_BONUS lands on reel 2.
- Pile of Gold: on 12% of spins that show a Bonus-class coin, 1-3 symbols are added over pay symbols outside winning lines: coins on reels 1 and 3, STRIKE_BONUS on reel 2.
- Coin Strike: a STRIKE_BONUS plus a coin on reel 1 or reel 3 (not both) collects the Bonus-class coins.
- Bonus Game: a STRIKE_BONUS plus coins on both reel 1 and reel 3. Every coin showing is paid, then 3 respins; any new coin resets them to 3; Strike coins stick, other coins do not. A Strike coin has its own cash value here. Each coin pays once, when it lands. At most 60 respins.

## Settlement
Round multiple = lines + Coin Strike or Bonus Game coins, capped at 10,000x net stake. Payout = floor(net stake x multiple), also at most `terms.maxWinCents`. The round is capped; the stake is not refused for the cap. Net stake = stake minus `terms.commissionPercent`.

Return: about 96.0% of the net stake by exact calculation (the platform states about 96.3%, simulated, and uses 96.6% in its guard). At an example 10% commission the stake returns about 86.4%. Expected value is negative.

## Observation
`phase`, `initialGrid`, `grid` (both `grid[reel][row]`), `coins` (keys "reel:row"; `symbol`, `kind`, `tier`, `value`), `lines` (`line` 1-5, `rows`, `symbol`, `value` before the divide by 5), `pileOfGold` (added cells or null), `coinStrike` (boolean), `bonus` (null or `respins`, `history`, `grid`), `awards` (`category`, `kind`, `tier`, `value`, `multiple`, `line`, `position`), `breakdown` (`lines`, `coinStrike`, `bonusGame`, `jackpots`, `capAdjustment`), `multiplier`, `capped`, `maxWinMultiplier`.

## Timing
No decision timer; one round per match.
