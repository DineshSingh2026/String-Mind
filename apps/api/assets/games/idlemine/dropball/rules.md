# Drop Ball: official rules

## Mode and stakes
`solo` only: one player against the house. One match is one drop of three balls. Default stake range 1000-60000 cents, and 1000-10000 cents per card; live values are in `capabilities` and in the rules endpoint (`limits.minBetCents`, `limits.maxBetCents`).

## Options
```json
{ "bets": [ { "card": "A", "amountCents": 1000 }, { "card": "Q", "amountCents": 1000 } ] }
```
- `card` is a string: `"A"`, `"K"`, `"Q"`, `"J"`, `"10"` or `"9"`.
- `amountCents` is a positive integer.
- At most 50 entries. Entries on the same card are added, and each card's total must be within the per-card limits.
- `stakeCents` must equal the sum of all `amountCents`.

## The drop
Three balls drop. Each lands independently on one of the six cards, all equally likely: card index `floor(u x 6)` in the order A, K, Q, J, 10, 9, where u is one 32-bit value of the committed stream divided by 2^32.

## Actions and timing
There are no actions. The round is drawn and settled when the match starts, `legalActions` is `[]`, and there is no turn deadline, so no turn can be missed. Posting an action returns `ILLEGAL_ACTION`.

## Observation
`phase`, `balls` (the three cards), `payouts`, `bets` (each with `card`, `amountCents`, `hits`), `cards`, `legalActions`.

## Settlement
The commission is `ceil(stakeCents x terms.commissionPercent / 100)` (rounded up to a whole cent) and comes off the stake first; `net = stakeCents - commission`. Read the percent from `terms`; where this file shows 10% it is only the example the platform guide uses. The net is split over the card bets in proportion to their amounts, each part rounded down to a cent, and leftover cents go one each to the bets in order (A, K, Q, J, 10, 9). A card bet pays `floor(its net part x payouts[number of balls on it])`; a card with no ball pays 0.

| balls on your card | default multiplier | chance for one card |
|---|---|---|
| 0 | 0 | 125/216 |
| 1 | 2 | 75/216 |
| 2 | 3 | 15/216 |
| 3 | 4 | 1/216 |

Default return: 199/216 = 92.13% of the net stake on every card. Multipliers are admin defaults; the rules endpoint (`limits.payouts`) is authoritative and `returnToPlayer` shows the return after commission.

## Errors
- `INVALID_OPTIONS`: no bets, more than 50 entries, unknown card or field, an amount that is not a positive integer, or a card total outside the per-card limits.
- `STAKE_MISMATCH`: `stakeCents` differs from the sum of the bets.
- `MAX_WIN_EXCEEDED`: the best possible drop for your bets would pay above the max win per round.

## Example quote body
```json
{ "game": "dropball", "mode": "solo", "stakeCents": 2000, "options": { "bets": [ { "card": "A", "amountCents": 1000 }, { "card": "9", "amountCents": 1000 } ] } }
```
