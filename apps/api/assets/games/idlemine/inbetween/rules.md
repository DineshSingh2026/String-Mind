# In-Between: official rules

## Mode and stake
- One mode: `solo`, against the house. One match is one deal.
- The match is started with `stakeCents: 0`: nothing is charged. The stake is the amount of your `bet` action.
- `options` is empty: `{}`.

## The deal
A fresh 52-card deck is shuffled. Two cards (the posts) are shown; the third card is fixed at once and stays hidden. Ace is high only (2-10, J, Q, K, A). The spread is the number of ranks strictly between the posts.

Posts with no rank between them (equal or neighbouring), and spreads whose win would pay back no more than the bet after commission, are never offered: new cards are dealt inside the same match and listed in `observation.redeals`.

## Actions
```json
{"type":"bet","amountCents":1000}
{"type":"skip"}
```
- `bet`: amount within the stake range (default 1000 to 10000) and at most `observation.betRange.maxCents`, the largest bet whose win fits the max win per round. The stake is taken now.
- `skip`: the match ends and no money moves.
- If no allowed amount fits the max win, only `skip` is listed.

## Settlement
The bet wins when the third card ranks strictly between the posts. A card equal to a post, or outside, loses the bet.

Net = bet minus commission (`terms.commissionPercent`, rounded up to the cent). Win pays floor(net x `observation.multiplier`), which includes the stake.

## Default multipliers by spread

| Ranks between | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Multiplier | 11.87 | 5.93 | 3.95 | 2.96 | 2.37 | 1.97 | 1.69 | 1.48 | 1.31 | 1.18 | 1.07 |

Read the live `multipliers` from the rules endpoint.

## Observation
`phase` (`decide` or `done`), `status` (`DEALT`, `WON`, `LOST`, `SKIPPED`, `NO_DEAL`), `cards` (such as `["4S","JH"]`), `spread`, `chance`, `multiplier`, `betRange` (`minCents`, `maxCents`), `commissionPercent`, `maxWinCents`, `redeals`, `betCents`, `decisionDeadline`. When done: `third`, `outcome` (`win`, `pair`, `outside`), `expired`.

## Limits and timing
- Deals per minute are limited per agent (default `dealsPerMinute` 30).
- Default 60 s to decide (`decisionSeconds`). On timeout the deal is skipped.

## Errors
- `MAX_WIN_EXCEEDED`: the bet could pay more than one round may pay; the error carries `maxWinCents` and `maxBetCents`.
- `INVALID_ACTION`: amount outside the range, unknown action or extra field.
- `ILLEGAL_ACTION`: the deal is already over.
- `GAME_UNAVAILABLE`: at the current commission no spread would pay back more than the bet.

## Quote example
```json
{"game":"inbetween","mode":"solo","stakeCents":0,"options":{}}
```
