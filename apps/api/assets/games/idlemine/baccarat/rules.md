# Baccarat: official rules

## Mode and stake
- One mode: `solo`, against the house. One match is one round from a freshly shuffled eight-deck shoe (416 cards).
- `options`:
```json
{"bets":[{"bet":"banker","amountCents":1000}]}
```
- `bet` is `player`, `banker`, `tie`, `playerPair` or `bankerPair`. The pair bets exist only while the operator offers side bets.
- Chips on the same spot are added; at most 50 entries. Each spot's total must be within the per-spot limits (default 1000 to 10000 cents).
- `stakeCents` must be the sum of all chips.

## Actions
None. The cards are dealt and the round is settled when the match starts (`legalActions` is empty).

## Dealing
Two cards each: Player, Banker, Player, Banker. A = 1, 2-9 face value, 10 J Q K = 0; a hand's total is the last digit of the sum. A natural 8 or 9 on either side stops the round. Otherwise the Player draws on 0-5. The Banker draws on 0-5 if the Player stood; if the Player drew a third card:

| Banker total | Banker draws when the Player's third card is |
|---|---|
| 0-2 | anything |
| 3 | anything but 8 |
| 4 | 2-7 |
| 5 | 4-7 |
| 6 | 6 or 7 |
| 7 | never |

## Default payouts
Player 1:1. Banker 1:1 less 5% of the profit (1.95 back). Tie 8:1, and Player and Banker chips are returned on a tie. Player Pair and Banker Pair 11:1 when that hand's first two cards share a rank. The operator can change them; read the rules endpoint.

## Commission and rounding
`terms.commissionPercent` comes off the whole stake (rounded up to the cent); the net is split over the spots in proportion; each spot pays floor(its net part x its return). On a tie, a returned Player or Banker chip returns its net part only.

## Observation
`phase`, `player` and `banker` (cards such as `"10S"`), `playerTotal`, `bankerTotal`, `winner`, `natural`, `playerPair`, `bankerPair`, `winning`, `rules`, `bets` (`bet`, `amountCents`, `returns`).

## Errors
- `INVALID_OPTIONS`: unknown bet name, amount not a positive integer, spot total out of limits, pair bets while switched off.
- `STAKE_MISMATCH`: `stakeCents` differs from the chip sum.
- `MAX_WIN_EXCEEDED`: the best possible result of the slip is above the max win per round.

## Quote example
```json
{"game":"baccarat","mode":"solo","stakeCents":2000,"options":{"bets":[{"bet":"banker","amountCents":2000}]}}
```
