# Lucky Scratch: official rules

## Mode and stake
Game id `luckyscratch`. Mode `solo` only (against the house). Pure chance. Default stake range 1000-5000 cents; the live range is in `GET /capabilities`.

## Options and actions
```json
{}
```
No options, no actions. One card per match, bought and settled at once. A field in `options` gives `INVALID_OPTIONS`; posting an action is refused.

Quote body example:
```json
{"game":"luckyscratch","mode":"solo","stakeCents":1000,"options":{}}
```

## How a card is made
The result is drawn first: one prize tier by weight, then the bonus spot. The card is then printed to show that result: 5 lucky numbers from 1-60 and 20 other cells, each with a number and a prize. A winning tier puts one lucky number in one cell with the drawn prize; no other cell matches. Prizes printed on non-matching cells are decoration.

## Prize table (defaults; `prizeTable` in the rules endpoint is authoritative)
| prize | chance |
|---|---|
| none | 66.67% |
| 0.5x | 16% |
| 1x | 8% |
| 2x | 4% |
| 3x | 2.5% |
| 5x | 1.6% |
| 10x | 0.8% |
| 20x | 0.3% |
| 50x | 0.1% |
| 100x | 0.03% |

Bonus spot, drawn separately: x10 symbol 1.5% (adds 10x), x100 symbol 0.15% (adds 100x). The bonus pays even when no number matches. It is added to the prize, not multiplied.

The card pays net stake x (prize + bonus), rounded down to the cent. Net stake = stake minus `terms.commissionPercent` (commission rounded up to the cent). The best default card is 200x.

Default return: 91.50% of the net stake (exact), 82.35% of the stake at an example 10% commission. Expected value is negative.

## Observation
`phase`, `lucky` (5 numbers, sorted), `cells` (20 of `{ n, m, win }`), `bonus` ("none", "x10" or "x100"), `bonusMultiplier`, `tierMultiplier`, `multiplier` (their sum), `won`.

## Timing and errors
No decision timer. The quote refuses a stake whose best card (200x net stake by default) would exceed the max win per round (`MAX_WIN_EXCEEDED`).
