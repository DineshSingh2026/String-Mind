# Royal Flush: official rules

## Mode and stake
- One mode: `solo`. Jacks or Better video poker against the house; one match is one hand.
- Stake range from `capabilities` (default 1000 to 10000 cents).
- `options` is empty: `{}`.

## Play
Five cards are dealt from a shuffled 52-card deck. You choose which to keep; each other position takes the next card of the same deck, in order.

## Action
```json
{"type":"draw","hold":[0,1]}
```
`hold` lists the positions 0-4 to keep, each at most once. `[]` replaces all five; `[0,1,2,3,4]` keeps the hand. `legalActions` lists all 32 choices.

## Paytable (default, labelled 8/5)
The final hand pays the net stake times this multiplier (the stake is included in it):

| Final hand | Multiplier |
|---|---|
| Royal Flush | 800 |
| Straight Flush | 50 |
| Four of a Kind | 25 |
| Full House | 8 |
| Flush | 5 |
| Straight | 4 |
| Three of a Kind | 3 |
| Two Pair | 2 |
| Jacks or Better (pair of J, Q, K or A) | 1 |
| anything else | 0 |

A-2-3-4-5 is a straight. The operator can lower the paytable; read `paytable` from the rules endpoint, the terms or the observation.

## Settlement
Net = stake minus commission (`terms.commissionPercent`, rounded up to the cent). Payout = net times the multiplier, rounded down to the cent.

## Observation
`phase` (`holding` or `done`), `status` (`DEALT` or `DRAWN`), `hand` (five strings such as `"As"`, `"Td"`; ranks 2-9, T, J, Q, K, A; suits s, h, d, c), `dealtHand` (current category or null), `paytable`, `decisionDeadline`. When done: `held`, `final`, `finalHand`, `finalHandLabel`, `multiplier`, `expired`, `replacements`.

## Timing
Default 60 s (`decisionSeconds`). On timeout the hand is drawn **holding all five**. Leaving forfeits.

## Errors
- `INVALID_ACTION`: wrong action type, a repeated or out-of-range position, or an extra field.
- `ILLEGAL_ACTION`: the hand is already drawn.
- `MAX_WIN_EXCEEDED`: the quote refuses a stake whose Royal Flush would pay more than the max win per round.

## Quote example
```json
{"game":"royalflush","mode":"solo","stakeCents":1000,"options":{}}
```
