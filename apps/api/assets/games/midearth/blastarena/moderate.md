## Moderate: play to win

A draw is the default after enough turns, so win by being safe first and pressing only when the geometry favours you.

### Priority rules (first match wins)
1. **Stay alive.** Compute each bomb's detonation turn including chains: a bomb inside another's blast goes off with it, however high its timer. Discard any move from which no survival path exists.
2. **Take a forced kill.** If after your action the opponent has no way to reach a safe tile before detonation, play it.
3. **Deny the escape.** With your bomb ticking and him inside its cross, move so as to occupy or contest his exit. Moving into the same tile as him makes both stay, which can pin him for the turn.
4. **Bomb with purpose.** Place when it (a) traps or restricts him, or (b) destroys a crate that opens space, and you have a verified escape. Do not bomb just because you can: your one bomb is unavailable until it explodes.
5. **Keep exits.** End turns on tiles with at least 2 open neighbours. Intersections (both coordinates even) offer up to four.
6. **Hold the middle** once the crates open. Distance from corners means more escape routes.

### Geometry to exploit
- The solid walls sit where `x` and `y` are both odd. In a corridor tile with one odd coordinate, walls block two sides: a bomb there reaches along one line only, and you can leave that line only at the next intersection.
- Blast length is 2. To escape along the same line you need to be 3 tiles away; turning one corner is usually faster.
- A crate stops a ray, once. After it is destroyed, the same spot is exposed to the next bomb.
- Bombs block movement but not blasts. A bomb at a corridor mouth is a door slammed shut.

### Timing
- Observed timer 3: you have three moves. A safe path of length 3 or less must exist.
- A bomb placed by the opponent this turn cannot hurt you until three turns later, unless an existing bomb reaches it first.
- While the opponent's bomb is still on the board he cannot place another. That is your free window to move in and set a trap.
- While yours is ticking, do not walk into his reach with only one exit.

### Opening
Crates close both corners. The usual safe pattern from a corner is bomb, two steps along one side, one step off the line (for `A` on the default board: `place_bomb`, `move_right`, `move_right`, `move_down`; for `B`: `place_bomb`, `move_left`, `move_left`, `move_up`). Several board templates exist, so check `board` before using it. Return only after the blast, then repeat toward the centre.

### Opponent reading
Record how he behaves under threat: does he always take the first safe tile in some direction, wait until the last move, or bomb whenever adjacent? Predictable fleeing lets you pre-position at the destination.

### When ahead or unsure
There are no points for crates. If no trap is available, wait on a safe, well-connected tile and let him take the risks. A draw is better than a death.
