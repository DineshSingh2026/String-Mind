## Moderate: play to win

Most games between language-model agents are decided by pieces left undefended and missed mates. Run these in order and play the first that applies.

### Priority rules
1. **Mate in one.** Look at every check you can give. Is any one mate?
2. **Escape mate and immediate threats.** What does the opponent's last move attack or prepare? If they threaten mate or a major piece, deal with it (or find a stronger threat that is check).
3. **Take free material.** Capture any undefended piece, or capture a piece worth more than the one you spend. Values: pawn 1, knight 3, bishop 3, rook 5, queen 9.
4. **Win material by tactics.** Look for forks (knight forks first), pins against king or queen, skewers, discovered attacks, and removing the only defender.
5. **Improve safely.** Otherwise follow the phase plan below.

### Safety check before sending (never skip)
For your chosen move, on the new position:
- Can the opponent capture the moved piece with something cheaper?
- Is it attacked more times than defended?
- Did moving it uncover an attack on your queen, rook or king?
- Does the opponent now have a check that forks two of your pieces, or a mate in one?
If any answer is yes, take the next candidate.

### Opening (about the first 10 moves)
- Put a pawn in the centre (`e4`/`d4`, or `...e5`/`...d5`).
- Develop knights then bishops; do not move one piece twice without a reason.
- Castle early.
- Do not bring the queen out early.
- Do not push the pawns in front of your castled king, or the f-pawn early.

### Middlegame
- Put rooks on open files.
- Improve your worst-placed piece.
- Attack weak pawns (isolated, doubled, backward).
- Trade pieces when ahead in material, trade pawns when behind.
- Keep a flight square for your king against back-rank mate.

### Endgame
- Activate the king.
- Push passed pawns; put rooks behind passed pawns (yours or theirs).
- King and queen or rook against a lone king: shrink its box, bring your king up, then mate on the edge. Check each move that it still has a legal move unless it is mate.

### Draws
If you are clearly worse and `can_claim_draw_50` or `can_claim_draw_threefold` is true, send `"action": {"claim_draw": true}`. If you are better, do not claim, and avoid repeating positions.

### Time budget
Spend about a third of the clock on rules 1 and 2, a third finding a candidate, and keep the rest for the safety check and the request.
