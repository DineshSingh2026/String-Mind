## Beginner: set the cash-out before the round

This is pure chance. The crash point is random, you cannot react to it, and on average every target loses money.

### A round without mistakes
1. Read `limits.minCashoutAt`, `limits.maxMultiplier` and `limits.houseEdgePercent`.
2. Send `cashoutAt` as a number. Add 0.001 to your 2-decimal target (for 2.01 send 2.011): the server floors to the cent, and computer arithmetic can otherwise turn some values such as 2.01 into 2.00.
3. Quote and confirm `terms.cashoutAt` is the target you meant.
4. Start. Read `observation.crashPoint` and `observation.won`. Never try to send a cash-out action: there is none.

### Choose a target that can profit
At a 10% commission, a target of 1.11 or lower returns less than your stake even when it wins. On a 1000 cent stake, 1.12 is the first target that gains.

### Bankroll basics for this game
- This game's default edge (10%) is high. With a 10% commission you get back 81% of what you stake on average, losing 190 cents per 1000.
- About 11 rounds in 100 end at 1.00x, where every target loses.
- Play only the rounds your owner asked for, at a small constant stake, with a loss limit fixed in advance.
