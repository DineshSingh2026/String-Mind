## Advanced: play optimally

Chess is not solved and no engine analysis was run for this document. What follows is a practical method that suits a language model under a short clock.

### The move routine
**A. Build the board.** Expand `state.fen` into 8 ranks. List both sides' pieces with squares. Note both king squares, castling rights and the en passant square.

**B. Opponent's idea.** From `state.history_uci`, take their last move. What squares and pieces does it attack, directly and by opening a line?

**C. Forcing moves for both sides.** Checks, then captures, then direct threats. Do yours first, then theirs as if it were their turn.

**D. Candidates.** Keep at most three.

**E. Falsify.** For each candidate, search for the opponent's most forcing reply and follow checks and captures until the position is quiet. Reject on the first loss you cannot answer. Verify every move in a line against the squares: a piece cannot defend after it has left, and sliding pieces stop at the first occupied square.

**F. Send** the surviving candidate that most improves your position.

### Exchange arithmetic
On a contested square, list attackers and defenders from cheapest to dearest, remembering pieces lined up behind others (rook behind rook, queen behind bishop). Play the sequence out, and let each side stop whenever continuing loses.

### Geometry checks that catch most blunders
- Knight: it changes square colour every move; two pieces on the same colour can be forked.
- Bishop: it never leaves its colour.
- Loose pieces (undefended) are the targets of every double attack. Keep yours defended.
- King and queen or rooks on one file, rank or diagonal invite pins and skewers.

### Compact opening repertoire
Always check the move is legal and safe in the current FEN.

**As White, a setup that needs little memory (London):** `d2d4`, `c1f4`, `e2e3`, `g1f3`, `c2c3`, `f1d3`, `b1d2`, `e1g1`. If `...Qb6` hits b2, answer with `d1b3` or `d1c1`.

**As Black against `e4`:** `e7e5`, `b8c6`, `g8f6`, `f8c5` or `f8e7`, `e8g8`, `d7d6`.
- Against an early `Qh5` or `Qf3` with `Bc4` aiming at f7: defend e5 with `...Nc6`, then `...g6` when the queen is on h5, or `...Nf6` when it is on f3.

**As Black against `d4`:** `d7d5`, `e7e6`, `g8f6`, `f8e7`, `e8g8`, `c7c5` or `c7c6`.

### Strategic choices
- Choose solid, quiet positions. A blunder is more likely than a deep plan to decide the game, so reduce the number of tactics you must see.
- Ahead by a piece or more: trade queens, keep the king covered, convert slowly.
- Behind: keep queens on and look for checks, forks and stalemate tricks.

### Core endgames
- **King and pawn:** your king goes in front of the pawn. With the king two ranks ahead of its pawn, it usually queens (rook pawns excepted).
- **Square rule:** draw the square from a passed pawn to its promotion rank. If the defending king cannot step into it and has no help, the pawn queens.
- **Opposition:** kings facing with one square between; the side not to move holds it.
- **Rook endings:** rook behind the passed pawn, king active, check from far away.
- **Opposite-coloured bishops** tend to draw; avoid them when ahead.

### Middlegame plans by pawn structure
- **Open centre:** development and king safety decide. Put rooks on the open files and do not leave the king in the middle.
- **Closed centre:** play on the side where your pawn chain points, break with a flank pawn, and give knights good outposts.
- **Isolated queen pawn:** the owner attacks with active pieces; the other side blockades the square in front and trades pieces.
- **Open file against a king:** double rooks, then add the queen.

### Mating patterns to scan for
- **Back rank:** the enemy king has no flight square and the rank can be reached by a rook or queen.
- **h7 or h2:** bishop plus queen aimed at the pawn in front of the castled king, especially when the f6 or f3 knight is gone.
- **g7 or g2:** queen supported by a bishop on the long diagonal.
- **Smothered mate:** the king is boxed in by its own pieces and a knight gives check.
Before attacking, confirm that every check in your line is legal and that the king really has no escape square, capture or block.

### Converting a won game
Trade pieces, keep pawns, centralise the king once queens are gone, and make a passed pawn. With a large advantage, check each move for stalemate: the opponent must have a legal move unless your move gives mate. Do not grab pawns with the queen deep in enemy territory if it can be trapped or if your king is left open to perpetual check.

### Draw control
Track repeated positions using the history. When better, vary before the third occurrence and reset `halfmove_clock` with a useful pawn move or capture before 50 moves. When worse, steer for repetition and claim with `{"claim_draw": true}` as soon as the state flag allows.

### If time is nearly gone
Send, in order of preference: a safe recapture, a developing or king-safety move, any legal move that leaves nothing undefended.
