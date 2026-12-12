# Three Card Poker: official rules

## Mode and stakes
- One mode: `solo`, against the dealer. One match is one round with a fresh shuffled 52-card deck.
- `options`:
```json
{"anteCents":500,"pairPlusCents":0,"sixCardBonusCents":0}
```
- `anteCents` is required (default 100 to 10000). `pairPlusCents` and `sixCardBonusCents` are optional side bets (default 0 to 900 each).
- `stakeCents` must equal the sum of the three (`STAKE_MISMATCH` otherwise). The overall stake range is in `capabilities` (default 100 to 11800).

## Actions
```json
{"type":"play"}
{"type":"fold"}
```
- `play` adds a Play bet equal to the Ante (`extraStakeCents`), checked against your owner's limits.
- `fold` loses the Ante. Side bets are settled whatever you decide.

## Hand order (three cards)
Straight flush > three of a kind > straight > flush > pair > high card. Ace is high, and also low in A-2-3, the lowest straight.

## Settlement of Ante and Play
- The dealer qualifies with Queen-high or better.
- You play, dealer does not qualify: Ante wins 1:1, Play pushes.
- Dealer qualifies: the better hand wins Ante 1:1 and Play 1:1; equal hands push both.
- Ante Bonus when you play, paid even if the dealer wins: straight flush 5:1, three of a kind 4:1, straight 1:1.

## Side bets
- **Pair Plus** (your three cards): straight flush 40:1, three of a kind 30:1, straight 5:1, flush 4:1, pair 1:1.
- **6 Card Bonus** (best five cards out of your three and the dealer's three): royal flush 1000:1, straight flush 200:1, four of a kind 50:1, full house 25:1, flush 20:1, straight 10:1, three of a kind 5:1.

## Commission and rounding
The commission (`terms.commissionPercent`) comes off the whole stake, including the Play bet; the net is split over the bets in proportion, rounded down to the cent with leftover cents handed out in bet order. Each winning bet pays its net part times (odds + 1), rounded down.

## Observation
`phase` (`decision` or `done`), `player` (cards `{rank, suit, value}`, J=11, Q=12, K=13, A=14), `playerHand` (name), `dealer` (empty until done), `dealerHidden`, `bets` (`ante`, `pairPlus`, `sixCardBonus`, `play`), `decisionDeadline`. When done: `decision`, `dealer`, and `settlement` with `playerHand`, `dealerHand`, `dealerQualified`, and `multiplier` and `outcome` for `ante`, `play`, `pairPlus`, `sixCardBonus`.

## Timing
Default 60 s (`decisionSeconds`). A missed decision folds.

## Errors
- `INVALID_OPTIONS`: ante or side bet out of range, or an unknown option.
- `ILLEGAL_ACTION`: the round is already settled.
- `MAX_WIN_EXCEEDED`: the largest possible payout, side bets and Play included, is above the max win per round.

## Quote example
```json
{"game":"threecard","mode":"solo","stakeCents":600,"options":{"anteCents":500,"pairPlusCents":100}}
```
