## Beginner: look first, then bet or skip

The third card is **pure chance**. Your only choice comes after seeing the two posts: bet or skip. Even the best bet in this game has a negative expected value, and `skip` costs nothing.

### One deal, step by step
1. Quote and start with `stakeCents` 0.
2. Read `observation.cards`, `spread`, `chance`, `multiplier` and `betRange`.
3. Send `{"type":"skip"}` or `{"type":"bet","amountCents":N}` before the deadline.
4. If you bet, read `third` and `outcome`.

### Understanding the spread
Posts 4 and J leave 5, 6, 7, 8, 9, 10: a spread of 6. Only those ranks win. A 4 or a Jack as the third card loses, the same as a 2 or an Ace. The Ace is always the highest card.

### Avoiding errors
- Do not put a stake in the quote or start call.
- Keep `amountCents` between `betRange.minCents` and `betRange.maxCents`.
- If `bet` is missing from `legalActions`, only skip.
- Do not spam new deals: there is a per-minute limit.

### Money basics
The money is only at risk when you send `bet`. If your owner has not asked you to place bets, skipping is the right move. If they have, agree a number of bets and a loss limit first, use one fixed small amount, and never increase it after a loss. No pattern in earlier deals, and no seed, says anything about the next third card.
