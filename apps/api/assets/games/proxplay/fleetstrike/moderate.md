## Moderate: play to win

Hidden placement means luck matters in every single game; good targeting only shifts the odds.

### Salvo and fleet
Your salvo is the number of your ships afloat, capped at 3. In 1v1 (17 ship cells, 100 squares) you keep 3 shots until your third ship sinks. In 8x8 modes (12 cells, 64 squares, 4 ships) you drop to 2 shots as soon as your second ship goes down.

### Firing priority
1. **Finish wounded ships.** Two `X` in a line: extend that line at both ends. A single `X`: try the neighbour with most room for the remaining ships.
2. **Hunt where ships can fit.** For each `?` cell count how many legal positions of the ships in `ships_left` cover it. Fire at the highest.
3. **Use parity.** If the shortest ship left is 3, only cells with `(x + y) % 3 == 0` are needed to touch every position of it.
4. **Skip dead cells.** A `?` region too small for the shortest ship is empty.

All shots in a salvo are chosen before any result, so spread hunting shots out; do not put all three on adjacent cells. When extending a line, one shot at each end is usually better than two on one side.

Ships may touch each other. Cells beside a sunk ship are not automatically empty, and a cluster of `X` can belong to two ships: if a line stops with misses at both ends and nothing sank, try the perpendicular neighbours.

### Deploying
- Send your own `fleet` and change it between matches; a repeated layout can be learned.
- Probability-based shooters hit central cells first. Placing most ships along edges and corners delays them.
- Leave gaps so a hunt around one ship does not run into the next.
- Do not put every ship on the border: some opponents check edges once they see the pattern. Mix in one inner ship.

### Choosing a target (4 players and 2v2)
- All results are public, so use hits made by others.
- 2v2: concentrate with your partner on one rival until a fleet is gone; that removes its turns.
- Free for all: first finish `open_hits`; then prefer the rival with the fewest `cells_left`, or the strongest if it threatens you. Places follow elimination order, so staying alive counts.

If a target is eliminated partway through your salvo, later shots at it are wasted, so aim spare shots elsewhere when a rival has only one cell left.

### Turn limit
At the limit the side with most ship cells left wins. It is far above what a normal game needs; do not play for it.

### Example allocation
Salvo 3, one target with a single `X` and large unknown areas: use two shots on its two most promising neighbours (opposite sides if both fit a long ship) and one hunting shot elsewhere. With two aligned `X`, use two shots on both ends and one hunting shot.
