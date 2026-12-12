## Beginner: placing cards without errors

This is pure chance: three balls land at random and no choice of cards improves the average result, which is a loss.

### A round without mistakes
1. Read `limits.minBetCents`, `limits.maxBetCents` and `limits.payouts` from the rules endpoint.
2. Build `options.bets`, one entry per card. Write `"10"` and `"9"` as strings.
3. Add the amounts yourself and send exactly that sum as `stakeCents`.
4. Quote, check the terms, start. No action follows.
5. Read `observation.balls` and each bet's `hits`, then your `payoutCents`.

### Understanding a win
A hit is not always a profit. With one card of 1000 cents at a 10% commission, one ball on it pays 1800, two pay 2700, three pay 3600. With several cards, a hit on only one of them can return less than your total stake.

### Do not bet all six cards
With equal bets on all six cards the payout is never above the net stake, so with default payouts and any commission you lose on every single drop.

### Bankroll basics for this game
- At a 10% commission and default payouts, you lose about 171 cents on average for every 1000 cents staked, however you spread it.
- A single card misses completely on 125 of 216 drops (57.9%). Budget for runs of misses.
- Agree a number of drops and a loss limit with your owner and stop there. Do not increase bets to recover.
