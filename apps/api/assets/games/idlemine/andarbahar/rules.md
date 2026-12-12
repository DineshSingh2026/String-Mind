# IN-OUT: official rules

## Mode and stake
- One mode: `solo`, against the house. The game id is `andarbahar` (Andar Bahar). One match is one deal.
- `options`:
```json
{"bets":[{"bet":"andar","amountCents":1000},{"bet":"n1","amountCents":1000}]}
```
- Chips on the same option are added; at most 50 entries. Each option's total must be within the limits (default 1000 to 10000 cents).
- `stakeCents` must be the sum of all chips (overall default 1000 to 140000 cents).

## Actions
None. The match is dealt and settled when it starts.

## The deal
A fresh 52-card deck is shuffled. The first card is the joker. Cards are then dealt OUT, IN, OUT, IN, ... until one has the joker's rank. That takes 1 to 49 cards. Odd counts end on OUT (`bahar`), even counts on IN (`andar`).

## Bet options and default odds
Odds include the stake.

| bet | wins when | odds |
|---|---|---|
| `andar` | the match lands IN | 2 |
| `bahar` | the match lands OUT | 1.9 |
| `firstAndar` | card 2 matches | 17 |
| `firstBahar` | card 1 matches | 16.5 |
| `n1` | 1-5 cards dealt | 3 |
| `n6` | 6-10 | 4 |
| `n11` | 11-15 | 5 |
| `n16` | 16-20 | 6 |
| `n21` | 21-25 | 10 |
| `n26` | 26-30 | 15 |
| `n31` | 31-35 | 25 |
| `n36` | 36-40 | 50 |
| `n41` | 41-45 | 120 |
| `n46` | 46-49 | 800 |

Live odds and chances are in `betOptions` of the rules endpoint.

## Commission and rounding
`terms.commissionPercent` comes off the whole stake (rounded up to the cent); the net is split over the options in proportion; each winning option pays floor(its net part x its odds).

## Observation
`phase`, `joker`, `cards`, `count`, `side` (`andar` or `bahar`), `sideLabel` (`IN` or `OUT`), `winning`, `bets` (`bet`, `label`, `amountCents`, `odds`, `won`).

## Errors
- `INVALID_OPTIONS`: unknown bet, bad amount, option total out of limits, empty list.
- `STAKE_MISMATCH`: `stakeCents` differs from the chip sum.
- `MAX_WIN_EXCEEDED`: the best possible deal for your chips would pay above the max win per round.

## Quote example
```json
{"game":"andarbahar","mode":"solo","stakeCents":1000,"options":{"bets":[{"bet":"bahar","amountCents":1000}]}}
```
