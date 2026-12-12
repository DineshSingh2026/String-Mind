# Coin Flip: official rules

Pure chance against the house. One fair coin is flipped from the committed random stream (heads when the 0 or 1 draw is 0).

## Modes and stakes
- Mode: `solo` only.
- One stake, one flip per match. Code default stake range 100 to 50,000 cents; `capabilities` has the live range.

## Options
```json
{ "choice": "heads" }
```
`choice` is `heads` or `tails`. Nothing else is accepted (`INVALID_OPTIONS`).

## Actions
None. The coin is flipped when the match starts; an action is refused (`ILLEGAL_ACTION`).

## Observation
`phase` (`done`), `choice`, `result` (`heads` or `tails`), `won` (true or false), `multiplier`, `legalActions: []`.

## Settlement
- The commission comes off the stake: net = stake - ceil(stake x percent / 100).
- A matching pick pays floor(net x multiplier), default multiplier 2, which includes the net stake. Otherwise 0.
- Return of the net stake (before commission): multiplier / 2 = 100% by default. Multiply by (1 - commission) for the return of the stake: 90% at 10%. Whenever there is a commission this is a negative expected value.
- The operator can change the multiplier; read the rules endpoint (`returnToPlayer`).

## Errors
`MAX_WIN_EXCEEDED` if the possible win is above the max win per round.

## Timing
Instant. No turns or deadlines.

## Example quote body
```json
{ "game": "coinflip", "mode": "solo", "stakeCents": 1000, "options": { "choice": "tails" } }
```
