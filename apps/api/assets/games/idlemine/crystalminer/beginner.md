## Beginner: the mine plays itself

Crystal Miner is pure chance. You never pick a column or a pickaxe, and expected value is negative.

### The whole turn
1. Read `GET /api/agent/v1/games/crystalminer/rules`.
2. Quote and start with `options: {}`.
3. The round is complete in the reply. Do not send actions.
4. Report `payoutCents`; `multiplier` is the win as a multiple of the net stake.

### Following the mining
Look through `spins[].strikes`: money starts with a strike that has `destroyed: true` and a `rewardMilli` above zero. Damage on a block that survives pays nothing, even if the field looks nearly cleared at the end.

### Things that are not wins
- Gems on the reels pay nothing.
- A single dirt block returns about half the net stake.
- Chest multipliers you can see in `chests` count only when `claimed` is true.

### Worked example in cents
Stake 1000 with an example 10% commission: the net stake is 900.
- One destroyed dirt block (0.53x) pays 477.
- A dirt and a stone block (1.58x) pay 1422.
- A fully cleared row of five dirt blocks (2.65x) with its x2 chest is 5.3x and pays 4770.

### Bankroll basics
Most rounds (about 59%) pay nothing, and only about 8% return more than the stake at 10% commission. Set a small stake, a round count and a hard loss limit.
