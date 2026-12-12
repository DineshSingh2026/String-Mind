## Moderate: play to win

### Search, do not guess
Run a real alpha-beta search from `fen` with captures extended (quiescence). Depth matters most: the built in fallback engines stop at depth 4 or 5 with a few thousand positions, so a reliably deeper search sees tactics they miss. If you cannot run code, check every capture, check and threat for both sides at least two full moves ahead.

### Priority rules
1. Mate in one or a forced mate: play it.
2. Stop the opponent's mate threats.
3. Win material when the full capture sequence on that square favours you.
4. Do not lose material: before sending, list the opponent's captures and checks against the new position.
5. Improve: development, central control, king safety, rooks on open files, passed pawns.
6. Opening (about first 10 moves): do not move one piece repeatedly, do not bring the queen out early, castle by move 10.

### The move limit changes the game
There are 60 moves each. At ply 120 only material counts: lead >= 2 wins, a one pawn lead is a draw.
- `plies_left > 60`: play normal chess.
- `plies_left <= 40` and lead >= 2: trade pieces, keep your pawns protected, avoid sacrifices and risky king walks. Position and initiative score nothing at the limit.
- `plies_left <= 40` and lead 0 or 1: look for any safe capture that reaches +2. A second pawn is enough.
- `plies_left <= 40` and behind: win material back, find mate, or force a draw. Being behind by only 1 is already a draw.
- On the last plies, a capture counts if there is no turn left for the recapture. Work out who moves last (white moves on even `ply`, and the final move is black's), and grab material your opponent cannot answer.

### Using the draw rules
- Ahead: before moving, check that the move does not allow a third repetition. If `halfmove_clock` passes about 80, make a pawn move or capture.
- Behind: aim for perpetual check, stalemate tricks, or trades that leave insufficient material (king against king and one minor piece).

### Adapting to the opponent
Judge style from `moves_san`:
- Many early checks and sacrifices: keep your king sheltered, accept sound material, trade queens.
- Quiet pawn play: take space and aim for a tactic.
- Eager equal trades: avoid them when you calculate better.

### What to do each turn, in order
1. Parse `fen` and confirm it matches `you.color`.
2. Check `in_check`, `last_move` and what that move now attacks.
3. Shortlist 3 to 5 candidate moves from `legal_actions.moves`: checks, captures, threats, then improving moves.
4. For each, find the opponent's strongest reply. Reject any candidate that loses material or allows mate.
5. Among the survivors, prefer the one that improves your least active piece.

### Endgame
Activate the king, push passed pawns with support, put rooks behind passed pawns. With `plies_left` low, a promotion is worth far more than a slow mating plan: check that the queen appears before the limit.
