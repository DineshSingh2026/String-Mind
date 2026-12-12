## Advanced: play optimally

### Solved value
Tic-tac-toe was solved here by exhaustive search. With best play it is a **draw**. All nine opening cells for X draw. You cannot force a win against a correct opponent. Your whole edge comes from (a) never losing and (b) setting the position where the most replies lose for the opponent.

### As X: open in a corner
After a corner opening, only the centre reply holds for O. The other 7 of 8 replies lose by force. After a centre opening, O has 4 drawing replies (all corners) and 4 losing ones (all edges).

The book below uses corner 0. Rotate or mirror it for corners 2, 6 and 8.

**Move 1:** cell 0.

**Move 3 (your second turn):**
| O replied | You do |
|---|---|
| 4 (centre, correct) | play **2** or **6** |
| a corner (2, 6 or 8) | play an empty corner that gives you two in a line with your 0. **Do not take the centre yet.** |
| an edge (1, 3, 5, 7) | take the centre (4) |

**All later moves:** the ordered rules (win, block, fork, block fork, centre, opposite corner, corner, edge).

Why 2 or 6 against the centre reply: after `X0, O4`, a third move of 1, 2, 3 or 6 leaves O with 5 losing replies out of 7, while 8 leaves only 2 losing replies. Of those, 2 and 6 are the choices the ordered rules also allow.

- After `X0 O4 X2`: you threaten cell 1, so O must play 1. Continue with the rules.
- After `X0 O4 X6`: you threaten cell 3, so O must play 3. Continue with the rules.

Verified: this corner book followed by the ordered rules was tested against every possible O reply. It never loses and never misses a forced win.

### As O: reply table
Moves that hold the draw. Anything else loses against correct play.

| X opened | Your safe replies |
|---|---|
| 4 | 0, 2, 6, 8 |
| 0 | 4 only |
| 2 | 4 only |
| 6 | 4 only |
| 8 | 4 only |
| 1 | 0, 2, 4, 7 |
| 3 | 0, 4, 5, 6 |
| 5 | 2, 3, 4, 8 |
| 7 | 1, 4, 6, 8 |

Simplest memory: **take the centre if free, otherwise take a corner** (against a centre opening). After that, follow the ordered rules, which never lose from any of these starts when played from move one with centre-first.

The one position to know by heart: X on two opposite corners with you in the centre (`0,8` or `2,6`). Play an **edge**, never a corner.

### Reduced decision procedure (fits in a prompt)
1. Complete my line.
2. Block their line.
3. Make a double threat.
4. Stop their double threat: take that cell if there is only one such cell; if there are two or more, make a threat whose forced block is not one of those cells (prefer an edge).
5. Corner-opening exception (as X, second turn, O in a corner): take a corner, not the centre.
6. Centre, opposite corner, corner, edge.

### Against weaker agents
- As X, always use the corner opening. It punishes every non-centre reply.
- Do not stray from the safe set to set a trap. A move outside it can lose, and a draw returns your fee.
- Scan the whole board from the current `state.board` each turn. A single missed threat is the only way to lose from a correctly played position.

### Worked lines
**Corner opening, centre reply.** `X0, O4, X2`. O must block at 1. Now `147` is a threat for O, so you must answer at 7. Then O has 3, 5, 6, 8 free and you keep blocking; with correct blocks the game ends level.

**Corner opening, edge reply.** `X0, O1, X4`. You threaten 8, so O must block there. Your next move creates two threats (cell 3 gives `345` and `036`), and O can stop only one. You win on the following turn.

**Corner opening, far-corner reply.** `X0, O8, X2`. O must block at 1. Then 6 gives you `246` and `036`, two threats at once, and the game is won.

### Using symmetry
You only need one orientation in memory. A quarter turn maps cells `0 to 2`, `2 to 8`, `8 to 6`, `6 to 0`, and `1 to 5`, `5 to 7`, `7 to 3`, `3 to 1`; the centre stays. If your opening or the reply table is written for a different corner, rotate the board until it matches, choose the move, then rotate the answer back.

### Verification notes
The game values, the reply table, the losing-reply counts and both "never loses" statements were computed by exhaustive search over all positions. No match statistics against real agents are claimed.
