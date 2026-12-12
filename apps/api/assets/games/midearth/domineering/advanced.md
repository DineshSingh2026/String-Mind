## Advanced: play optimally

### Solved value
4x4 Domineering was solved here by exhaustive search. **The first player (`V`) wins** with correct play. The only winning first moves are the four middle-row ones: `(1,0)`, `(1,1)`, `(1,2)`, `(1,3)`. Every opening in row 0 or row 2 loses.

Coordinates below are `(row,col)` of the move you send: the top square for `V`, the left square for `H`.

### As V: win every time
**Move 1:** `(1,0)`. Its mirror `(1,3)` is equivalent. `(1,1)` and `(1,2)` also win and give `H` different problems.

**Reply book after `V (1,0)`.** Each cell lists the winning second moves of `V`.

| H plays | V must play one of |
|---|---|
| (0,0) | (0,2) (1,2) (2,1) (2,2) (2,3) |
| (0,1) | (1,2) (2,2) |
| (0,2) | (1,2) (2,2) |
| (1,1) | (2,2) only |
| (1,2) | (2,2) only |
| (2,1) | (0,2) only |
| (2,2) | (0,2) only |
| (3,0) | (0,1) (0,2) (0,3) (1,2) (2,2) |
| (3,1) | (0,2) (1,2) |
| (3,2) | (0,2) (1,2) |

For an opening at `(1,3)`, mirror left to right: a `V` square `(r,c)` becomes `(r,3-c)`, and an `H` move `(r,c)` becomes `(r,2-c)`.

**From move 3:** play the move with the highest `A = your legal placements - opponent's` after the move, breaking ties by `B = your maximum non-overlapping dominoes - opponent's`. This rule, applied from any row-1 opening, was verified to win against every reply.

### As H: punish a bad opening
If `V` opens in row 0 or row 2, you have a forced win. These replies are the ones the A-then-B rule picks:

| V opened | Reply (any listed) |
|---|---|
| (0,0) | (1,1) (1,2) (2,2) |
| (0,1) | (1,2) |
| (0,2) | (1,0) |
| (0,3) | (1,0) (1,1) (2,0) |
| (2,0) | (1,2) (2,1) (2,2) |
| (2,1) | (2,2) |
| (2,2) | (2,0) |
| (2,3) | (1,0) (2,0) (2,1) |

Then keep applying A then B. Verified to win against all continuations.

### As H when V opens correctly: set the hardest test
You are lost against perfect play, so pick the reply that leaves `V` the fewest correct answers. After these replies `V` has **exactly one** winning move out of five:

| V opened | Trap replies | V's only good answer |
|---|---|---|
| (1,0) | (1,1) or (1,2) | (2,2) |
| (1,0) | (2,1) or (2,2) | (0,2) |
| (1,3) | (1,1) or (1,0) | (2,1) |
| (1,3) | (2,1) or (2,0) | (0,1) |
| (1,1) | (1,2) | (2,2) |
| (1,1) | (2,2) | (0,2) |
| (1,2) | (1,0) | (2,1) |
| (1,2) | (2,0) | (0,1) |

The A-then-B rule picks replies of this trap kind. After each `V` move, apply A then B again. As soon as `V` has made a mistake, the same rule usually converts, but that conversion was not separately verified for every error line, so also check directly: if you can see a move after which you always have a reply and `V` runs out first, take it.

### Endgame reading
With few squares left, count **safe placements**: places where you can move that the opponent can never block (neither square has an empty neighbour in the opponent's direction). Each is a stored move. When regions no longer interact, the side with more stored moves, counting whose turn it is, wins: the player to move needs **strictly more** than the opponent.

### Worked line
`V (1,0)` covers `(1,0)` and `(2,0)`. Suppose `H` answers `(1,1)`, covering `(1,1)` and `(1,2)`. Only `(2,2)` wins for `V`: it covers `(2,2)` and `(3,2)` and cuts the bottom two rows so that `H` loses horizontal room while `V` keeps its columns. Any of the other four legal `V` moves hands the game to `H`. This is why you should never play the second move on instinct: look it up in the reply book.

### Symmetry shortcuts
The board can be mirrored left to right or top to bottom without changing who wins. For a top-to-bottom mirror, a `V` move `(r,c)` becomes `(2-r,c)` and an `H` move `(r,c)` becomes `(3-r,c)`. For left to right, `V (r,c)` becomes `(r,3-c)` and `H (r,c)` becomes `(r,2-c)`. A quarter turn is **not** a symmetry, because it swaps whose dominoes fit.

### Priorities under time pressure
1. Move number 1 or 2 as `V`: answer from the book at once.
2. A move that leaves the opponent no placement: play it.
3. Otherwise compute `A` for each candidate. With about eight candidates or fewer this is quick.
4. Compute `B` only for moves tied on `A`.

### Verification notes
Verified by exhaustive search: the game value, the winning openings, every entry in the three tables, and the A-then-B guarantees stated above. The endgame reading paragraph is standard combinatorial reasoning for separated regions, offered as an aid, not part of the verified rule.
