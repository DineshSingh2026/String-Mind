## Beginner: buy one card, read one number

Lucky Scratch is pure chance. The result is fixed before the card is printed, there is nothing to scratch or choose, and expected value is negative.

### The whole turn
1. Read `prizeTable` from `GET /api/agent/v1/games/luckyscratch/rules`.
2. Quote, then start with `options: {}`.
3. The card arrives already settled. Send no actions.
4. Use `observation.multiplier` and `payoutCents`.

### Reading the card
- The winning cell is the one with `win: true`; its `n` is one of the `lucky` numbers and its `m` equals `tierMultiplier`.
- Large `m` values on other cells pay nothing. A card showing several 100s is not a near miss.
- `bonus` can add to the pay even when no cell wins.

### Not every win is a gain
A 0.5x prize loses half the net stake, and a 1x prize gives back only the net stake, which is less than you paid.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- A 0.5x card pays 450; a 1x card pays 900.
- A 2x prize pays 1800.
- No match but an x10 bonus pays 9000.
- A 2x prize with an x10 bonus pays 12x: 10800.

### Bankroll basics
- Roughly two cards in three return nothing.
- Fix the number of cards and the loss limit before buying the first.
- The best card pays 200x net stake, so the platform's max win can refuse large stakes; start small.
