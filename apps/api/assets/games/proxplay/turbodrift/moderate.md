## Moderate: play to win

### Line choice
In this engine the inside lane is slower in speed but covers the corner faster, at any corner you take at the grip limit. The gain is largest in tight corners (about 17% at radius 20, 8% at 40, 4% at 80). So take `inside` whenever it is free. Change lane **before** the corner (`upcoming[0].in` over about 40), not in the middle of it, or you can slide wide.

### Priority order
1. **Mine ahead** (`hazards` with `distAhead` 8 to 80 in your lane): name another lane.
2. **Pass**: kart 4 to 10 m ahead and `upcoming[0].in` > 90: move to a different lane and boost. Staying behind it in the same lane caps your speed to its speed.
3. **Draft**: kart 10 to 25 m ahead: `lane: "draft"`, no boost.
4. **Defend**: `behind.distDelta` between 0 and -15 late in the race: `block`.
5. Otherwise `inside`.

### Boost management
- A full tank lasts 3.33 s × tank size (volt 1.0, razor 0.85, flux 0.95, surge 1.35).
- Boost only fires when the corner limit is at least 2.5 m/s above your current speed, so it is not wasted in corners, but turning it on just before a hairpin does little.
- Best moments: corner exit onto a long straight (`upcoming[0].in` > 120), and while completing a pass.
- Do not sit at 1.0: charge beyond full is lost. Spend above 0.85.
- Keep 0.5 or more for the final lap, then leave `boost: true` and finish with an empty tank.

### Drift
Keep `drift: true`. It costs under 1% corner speed plus a small scrub and fills the tank in corners tighter than radius 90. While trailing the kart ahead by up to 3 s it charges up to 50% faster.

### Slipstream
Works about 4 to 25 m behind a kart in the same lane, gets stronger as you close, and the tow fades over about 2 s after pulling out. Strength by track: orbital 1.25, neon-city 1.0, canyon 0.9. Pull out when the gap is under 10 m and a straight is coming.

### Mines (2 per race, last 25 s)
A mine lands 3 m behind you and arms after 0.5 s. A follower that is very close passes over it before it arms; a follower far back sees it and moves. Best case: a rival about 18 to 28 m behind, same lane, at racing speed (shorter in slow corners). A hit costs 40% speed, some boost and a spin.

### Adapting
- Rival's `boost` near 0: attack on the next straight.
- Rival's `hazards` > 0 and it is 15 to 30 m ahead: do not tuck in behind it.
- Rival mirroring your lane: change lane late, or wait until alongside (karts will not swing into a kart beside them).

### 3v3
Points are 6 down to 1. Protect team places: mine and block only opponents, and let a faster partner go.

### Reading the next 2.5 s
At 35 m/s a window covers close to 90 m. A corner with `upcoming[0].in` under 90 will be reached before your next order, so pick the lane for it now. A fixed lane number is held for the whole window; `inside` is re-resolved for the next corner as you go, which suits sequences that change direction.
