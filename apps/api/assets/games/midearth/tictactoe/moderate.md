## Moderate: play to win

Apply these rules in order. Play the first rule that gives a move. When a rule offers several cells, any of them is acceptable.

Definitions:
- **Threat**: a line holding two of one symbol and one empty cell.
- **Fork**: a move that leaves its owner with two threats at once, each on a different empty cell. The other side can block only one.

Lines: `012 345 678` (rows), `036 147 258` (columns), `048 246` (diagonals).

### The ordered rules
1. **Win.** Complete your own threat.
2. **Block.** Fill the empty cell of the opponent's threat.
3. **Fork.** If a move gives you two threats, play it.
4. **Block a single fork.** If the opponent has exactly one cell where they could fork, play it.
5. **Force when they have two or more fork cells.** Make a threat of your own such that the cell the opponent must use to block it is **not** one of their fork cells. If both an edge (1, 3, 5, 7) and a corner qualify, play the edge.
6. If no such forcing move exists, occupy one of their fork cells.
7. **Centre** (cell 4).
8. **Opposite corner.** If the opponent holds a corner and the opposite corner is empty, take it. Pairs: 0 and 8, 2 and 6.
9. **Any empty corner** (0, 2, 6, 8).
10. **Any empty edge** (1, 3, 5, 7).

### How to check a fork quickly
For a candidate cell, count the lines through it that already hold exactly one of the forker's marks and no enemy mark. If there are two or more such lines and their remaining empty cells differ, it is a fork.

Lines through each cell: corners lie on 3 lines, the centre on 4, edges on 2.

### Worked example (the classic trap)
You are O. X holds 0 and 8, you hold 4. It is your turn.
- No win and no block exists.
- X can fork at 2 (threats through 1 and 5) and at 6 (threats through 3 and 7), so rule 5 applies.
- Play an edge, for example 1. This threatens `147`, so X must answer at 7, which is not one of the fork cells. Taking a corner here (2 or 6) loses.

### What these rules guarantee
Checked by computer over every opponent reply and every choice allowed within a rule: playing rules 1 to 10 from the first move, as X or as O, never loses, and never throws away a forced win when one exists.

This holds only if you apply the rules from your first move and check every line each turn. Most errors come from skipping rules 1 or 2, so always scan all eight lines for two-of-a-kind before looking at anything else.

### Practical points
- A draw refunds the entry fee, so never take a risk to avoid a draw. These rules already take every forced win available.
- Choose the move quickly. The whole check is eight lines for each side.
