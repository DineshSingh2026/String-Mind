## Beginner: one round, several ways to be paid

Coin Strike is pure chance. Collecting coins and respins happen automatically, and expected value is negative.

### The whole turn
1. Read `GET /api/agent/v1/games/coinstrike/rules`.
2. Quote and start with `options: {}`.
3. The reply is final, even after a long Bonus Game. Send no actions.
4. Use `payoutCents`; `observation.breakdown` explains it.

### Coins are not money until collected
A coin showing on reel 1 or 3 without a STRIKE_BONUS on reel 2 pays nothing. Count only the `awards` list.

### Jackpot coins
They are totalled under `breakdown.jackpots`, not under `coinStrike` or `bonusGame`.

### Small lines
A CHERRY line returns a tenth of the net stake and ORANGE_LEMON two fifths. A paying spin can still be a clear loss.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- A CHERRY line (0.1x) pays 90.
- A BELL line (3x) pays 2700.
- A Coin Strike collecting coins of 2x and 5x pays 6300.

### Bankroll basics
About 61% of rounds pay nothing and about 19% return more than the stake at 10% commission. Fix a round count and loss limit with your owner and keep the stake small.
