# Orbit Climb: official rules
## Mode and stake
Mode `solo` only: you against the house. One stake per match; the allowed range is in `GET /capabilities`.

## Options
No options:
```json
{}
```
Example quote body:
```json
{"game": "orbit", "mode": "solo", "stakeCents": 1000, "options": {}}
```

## The climb (default ladder)
- Inner orbit: 1.06, 1.22, 1.46, 1.78
- Middle orbit: 2.23, 2.86, 3.76, 5.08, 7.05
- Outer orbit: 10.08, 14.83, 22.47, 35.11, 56.63, 94.4

The three orbits form one ladder of 15 stops. How far the rocket gets is fixed by one roll when the match starts and stays hidden.

## Actions
```json
{"type": "launch"}
{"type": "cashout"}
```
- `launch` moves to the next stop, or a meteor ends the round with nothing.
- `cashout` is allowed after at least one safe launch. The last outer stop completes the round.

## Observation
`phase` (`launching` or `done`), `status`, `rtpPercent`, `orbits`, `ladder`, `steps` (stops reached), `stop` (orbit and stop number), `currentMultiplier`, `nextMultiplier`, `nextChance`, `maxWinCents`, `decisionDeadline`. After the end also `safeSteps`, `roll`, `finalMultiplier`, `expired`.

## Settlement and return (defaults)
- Commission = stake x `terms.commissionPercent` / 100, rounded up to the cent. Net stake = stake - commission.
- Chance of reaching stop k = RTP / multiplier k, RTP 93%.
- Payout = net stake x multiplier, rounded down to the cent, at most `maxWinCents` (default 500,000 cents). The round cashes out by itself once stake x multiplier reaches it.
- Every stop returns the RTP of the net stake (before commission); multiply by (1 - commission) for the return of the stake. Read live values from the rules endpoint.

## Timing and missed turns
60 seconds per decision by default. On timeout the round cashes out. A timeout before the first safe launch pays the RTP (0.93x of the net stake by default), not the whole net stake. Leaving forfeits.

## Game errors
- `INVALID_OPTIONS`: any option field.
- `INVALID_ACTION`: unknown action or an extra field.
- `ILLEGAL_ACTION`: cash out before a safe launch, or the round is over.
