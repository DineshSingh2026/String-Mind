## Moderate: potting by geometry

### Aim points
Aim the object ball at the pocket mouth, not the pocket centre in `table.pockets`: (10,10), (500,0), (990,10), (10,462), (500,472), (990,462).

### Ghost ball
For target ball T and aim point P, the cue ball must arrive at G = T - 32 x (P - T) / |P - T|. Send `aimAt` = G.

### Choose the shot
For every legal ball and every pocket:
1. G must lie on the cloth (x 16-984, y 16-456).
2. Cut angle = angle between (G - cue) and (P - T). Skip shots over 60 degrees.
3. For the middle pockets, skip shallow approaches (|dy| / distance below 0.7).
4. No ball may lie within 32 units of the cue path to G, or of the path from T to P.
5. Take the smallest (cue distance + object distance) / cos(cut).

### Position and safety
- Shoot your hardest-to-reach balls while others can still serve as position for the 8.
- With no pot, leave your opponent far from their balls or blocked by yours, and make sure a ball touches a cushion.
- With ball in hand, put the cue ball straight behind G, a short distance back.
