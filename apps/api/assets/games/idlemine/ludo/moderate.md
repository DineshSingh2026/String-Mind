## Moderate: score each movable token

For each `move` entry let c = `from` and n = `to`. Add the following and pick the highest total.

### Gain
- Track or home-column move: n - c.
- Leaving the yard: +60.
- Reaching 56: +30.
- Capture: +2 x (captured token's position + 30) + 20.

### Danger
A square is safe if it is a safe square or in your home column (position above 50). Otherwise estimate p, the chance an opponent hits it before your next move, from the distance d (steps from their token forward to your square, only if their token can still reach it on the shared track):
- d 1-6: 1/6
- d 7-12: 1/36
- d 13-17: 1/216
- a yard token of theirs, for the squares 1-5 beyond their start: 1/36

Take the largest p per opponent, and combine opponents as 1 - (1-p1)(1-p2)...
Then **subtract** p(new square) x (n + 30), and if the token was on the board **add** p(old square) x (c + 30) for the danger you escape. Compute the new-square danger after removing any token you capture.
