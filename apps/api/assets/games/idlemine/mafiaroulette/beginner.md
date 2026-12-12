## Beginner: shoot, cash out and avoid the certain loss
Mafia Roulette is chance: the spin is secret and random. You see where the bullets sit relative to each other, never where the cylinder starts. With a 95% default return, expected value is negative and no timing or pattern reading changes that.

### One turn, step by step
1. Read `observation.phase`; stop if it is `done`.
2. If `canCashout` is true and `nextSafeChance` is 0 (`nextMultiplier` is null), send `{"type": "cashout"}` at once. The next chamber is certainly a bullet.
3. Else, if `canCashout` is true and you have reached your target number of empty shots, send `{"type": "cashout"}`.
4. Else send `{"type": "shoot"}`.

Send only the `type` field; do not copy the `multiplier` shown in `legalActions`.

### How many bullets
The first shot is empty with chance (6 - bullets) / 6: 83.33% with one bullet, 50% with three, 16.67% with five. More bullets mean rarer and larger wins.

### Check before relying on cash out
Read `canCashout` and `timeoutPolicy`. If the admin switched cash out off, only shooting continues the round, and shooting pays only if every empty chamber is fired.

### Bankroll
- Return of the stake = 95% x (1 - commission); 85.5% at a 10% commission, an average loss of 14.5 cents per 100 staked.
- Keep to your owner's budget and stop-loss. Do not add bullets to recover a loss.
