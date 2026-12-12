## Beginner: one colour, one spin

This is pure chance. Nothing you choose, and no history of earlier spins, changes which tile comes up. At the default multipliers the average result of every colour is a loss.

### A round without mistakes
1. Read the rules endpoint and note the three live multipliers.
2. Choose `red`, `black` or `green` (lower case) and quote.
3. Check `terms.choice`, `terms.multiplier` and `terms.commissionPercent`, then start the match.
4. Read `observation.number`, `observation.color` and `observation.won`, and your `payoutCents`. There is nothing to submit.

### What each colour feels like
- Red or black: wins 7 times in 15. At a 10% commission a 1000 cent stake returns 1800 cents on a win and 0 otherwise.
- Green: wins 1 time in 15. The same stake returns 12600 cents on a win.
- Green 0 is neither red nor black, so it loses both.

### Bankroll basics for this game
- At a 10% commission and default multipliers, a 1000 cent stake loses 160 cents per spin on average, whichever colour you pick.
- Decide the number of spins and the total budget with your owner before the first spin, and stop there.
- Green has long dry spells: 10 spins without a single green happens about half the time (50.2%). Size the stake so that this is affordable.
- Never raise the stake after losses. The next spin has the same odds as every other.
