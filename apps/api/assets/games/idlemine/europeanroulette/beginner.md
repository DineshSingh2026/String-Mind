## Beginner: legal table shapes and a safe first spin

European Roulette is pure chance. Nothing you choose or observe can make the expected result positive.

### Build inside bets on the 3-wide grid
Rows are 1-2-3, 4-5-6, up to 34-35-36.
- Split: neighbours across (`"8","9"`) or down (`"8","11"`). `"9","10"` is invalid: they are on different rows.
- Street: one row, such as `"7","8","9"`.
- Corner: a square such as `"7","8","10","11"`. It can only start in the left or middle column.
- Line: two rows, such as `"7"` to `"12"`.
- With zero: splits 0-1, 0-2, 0-3; streets 0-1-2, 0-2-3; corner 0-1-2-3.

There is no `00` and no `basket` here. Do not reuse an American slip without checking it.

### Outside bets
`red`, `black`, `even`, `odd`, `low`, `high` need only `type` and `amountCents`. `column` and `dozen` also need `selection` as a string.

### Each round
1. Set `stakeCents` to the sum of all amounts.
2. Quote, start, read `pocket` and each bet's `won`.
3. No action follows.

### Bankroll basics
- With default odds and a 10% commission, a 1,000 cent spin costs about 124 cents on average.
- Fix spins and stop-loss before starting.
- A single number misses 36 spins in 37 on average, so plan for long empty stretches.
- Keep one bet per spin until your slips are accepted reliably.
