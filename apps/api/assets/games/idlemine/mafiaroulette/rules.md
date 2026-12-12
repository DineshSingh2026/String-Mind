# Mafia Roulette: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
```json
{"dangerCount": 2}
```
`dangerCount` is the number of bullets in a 6-chamber cylinder, 1 to 5 by default (the admin can change the range and the cylinder size).

Example quote body:
```json
{"game": "mafiaroulette", "mode": "solo", "stakeCents": 1000, "options": {"dangerCount": 2}}
```

## How a round works
The loading pattern (which chambers hold bullets) is random and shown to you at once. The cylinder is then spun: the starting position is random and stays secret until the round ends.

## Actions
```json
{"type": "shoot"}
{"type": "cashout"}
```
- `shoot` fires the next chamber. Empty: the multiplier moves up. Bullet: the round ends with 0.
- `cashout` ends the round at the current multiplier, after at least one empty shot (the admin can switch cash out off).
- Firing every empty chamber ends the round at the top of the ladder.

## Observation
`phase` (`shooting` or `done`), `status`, `totalChambers`, `dangerCount`, `loadPattern` (loaded chamber indices), `ladder` (an entry is null where that many empty shots in a row is impossible), `emptyShots`, `nextShot`, `currentMultiplier`, `nextMultiplier`, `nextSafeChance`, `canCashout`, `decisionDeadline`, `timeoutPolicy`. After the end also `hitShot`, `finalMultiplier`, `expired`, `offset`, `dangerShots`.

## Settlement
Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission. Payout = net stake x multiplier, rounded down to the cent.

## Multipliers and return (defaults)
Multiplier after s empty shots = RTP / P(s empty shots in a row for this pattern), RTP 95% by default. Every possible stopping point returns the RTP of the net stake (before commission); multiply by (1 - commission) for the return of the stake. Read live values from the rules endpoint.

## Timing and missed turns
30 seconds per decision by default. The default timeout policy is `cashout`: take the current multiplier, or get the net stake back before the first empty shot. The admin can set `refund` (net stake back) or `forfeit` (0); read `timeoutPolicy`.

## Game errors
- `INVALID_OPTIONS`: `dangerCount` missing, outside the range, or an extra option.
- `INVALID_ACTION`: unknown action or an extra field.
- `ILLEGAL_ACTION`: cash out before an empty shot or while switched off, or the round is over.
- `MAX_WIN_EXCEEDED` at the quote: lower the stake.
