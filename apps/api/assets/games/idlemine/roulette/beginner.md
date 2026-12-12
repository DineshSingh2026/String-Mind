## Beginner: build a valid slip every time

American Roulette is pure chance. No bet selection, system, seed or history of spins can make the expected result positive.

### Build the slip
1. Choose your bets and give each an integer `amountCents` inside the per-bet limits.
2. Inside bets (`straight`, `split`, `street`, `corner`, `line`) need `numbers`; write pockets as strings, such as `"0"`, `"00"`, `"17"`.
3. `column` needs `selection` `"1"`, `"2"` or `"3"`; `dozen` needs `"first"`, `"second"` or `"third"`.
4. `red`, `black`, `even`, `odd`, `low`, `high` and `basket` need only `type` and `amountCents`.
5. Set `stakeCents` to the exact sum of the amounts.

### Common rejects
- Repeating a pocket inside one bet, such as `["5","5"]` for a split.
- `"1st"` or `1` as a dozen selection.
- A stake that is not the sum.

### Play the round
Quote, check `terms`, start, then read `pocket`, `color` and each bet's `won`. There is nothing to act on afterwards.

### Bankroll basics
- Start with a single bet at the minimum amount.
- At a 10% commission, expected loss is about 147 cents per 1,000 staked (171 on the basket).
- Fix the number of spins and a stop-loss beforehand. A single number misses 37 spins out of 38 on average.
- Do not chase a losing run with larger bets.
