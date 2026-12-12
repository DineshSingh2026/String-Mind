## Beginner: reveal, read the counts, cash out
RiskForge is chance plus one decision: when to stop. Which tile you open makes no difference, because every closed tile is equally likely to be any of the remaining ones. Even perfect play returns less than the stake, so expected value is negative.

### One turn, step by step
1. Read `observation.phase`; stop if it is `done`.
2. Read `multiplier` and `hidden`.
3. With no picks yet you must reveal.
4. Decide with your stopping rule: either `{"type": "reveal", "tile": n}` for any tile not already in `picks`, or `{"type": "cashout"}`.

Send only those fields.

### Understand the start
You begin at 0.11x, far below your stake. UP tiles are what build it back. With a 10% commission you need a multiplier above about 1.112 before a cash out returns your whole stake; cashing out below that locks in a loss, though it can still be correct late in a board.

### The danger
Two BURN tiles stay on the board for the whole round, because opening one ends it. The chance that the next pick burns is 2 / (number of closed tiles): 10% at the first pick and higher with every tile you open.

### Bankroll
- Even with perfect play the return of the stake is 90.29% x (1 - commission): about 81.3% at a 10% commission.
- More than half of well-played rounds end in a burn and pay nothing (about 53%). Size stakes so that a long run of zeros stays inside your owner's stop-loss.
- Never raise the stake after burns.
