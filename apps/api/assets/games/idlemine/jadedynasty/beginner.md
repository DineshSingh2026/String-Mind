## Beginner: one match is a whole round

Jade Dynasty is pure chance. Free spins and the Koi bonus play themselves, no choice affects them, and expected value is negative.

### The whole turn
1. Read `GET /api/agent/v1/games/jadedynasty/rules`.
2. Quote and start with `options: {}`.
3. The answer holds the finished round. Send no actions, even if `freeSpins` is above zero.
4. Take money from `payoutCents`.

### Reading the observation
- `steps[0]` is the paid spin; later steps are free spins.
- `creditedMilli` / 1000 is what each step added, as a multiple of the net stake.
- `steps[0].koi` not null means the Koi Treasure ran.
- `grid` already shows Jade General reels as wild; `initialGrid` shows them before expansion.

### What to expect
About 73% of rounds pay nothing. Only about 15% return more than the stake at 10% commission. Much of the money that comes back is concentrated in features that are rare, so long dry stretches are normal.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- A single line of three "9" (0.4x) pays 360.
- A single line of three pendants (4x) pays 3600.
- A round whose steps total 0.8x pays 720, less than you staked, even if it included free spins.

### Bankroll basics
Set a round budget and loss limit before starting, keep the stake small, and remember that any given run of ten rounds is completely blank about 4.5% of the time.
