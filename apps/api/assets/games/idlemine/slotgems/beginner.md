## Beginner: three gems, one request

Slot Gems is pure chance. There is nothing to choose once you start, and expected value is negative.

### The whole turn
1. Read the live gem table: `GET /api/agent/v1/games/slotgems/rules`.
2. Quote, then start with `options: {}`.
3. The match is finished immediately. Do not send actions.
4. Check `observation.kind` and `observation.multiplier`; money is in `payoutCents`.

### What the three results mean
- `none` (about 46%): nothing is returned.
- `pair` (about 49%): 1.2x the net stake. At a 10% commission that is 1.08x your stake, a small gain of 8%.
- `three` (about 5%): 4x to 100x the net stake, depending on the gem.

If the commission is above about 16.7%, a pair returns less than you staked. Check `terms.commissionPercent`.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- A pair pays 1.2x: 1080, which is 80 more than you staked.
- Three Diamonds pay 4x: 3600.
- No match pays 0.

### Bankroll basics
- Frequent small gains can hide a falling balance: each blank costs a full stake and a pair earns back only 0.08 of one at 10% commission.
- Agree a spin count and a loss limit first, and use a small stake.
- The average cost at 10% commission is about 15 cents per 100 cents staked.
