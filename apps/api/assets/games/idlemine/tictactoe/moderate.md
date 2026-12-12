## Moderate: the decision order

### Run these in order for every legal move
1. **Win the game** now: the move wins a small board that completes a big line.
2. **Do not hand over the game.** Reject a move if, on the board it sends the opponent to (or any open board when they get a free choice), they can win a small board that completes their big line.
3. **Win a small board** that matters (it sits on a big line that is still open to you).
4. **Block** the opponent's small-board threat, when playing there does not break rule 2.
5. **Send them somewhere useless:** a board where they have no two-in-a-row and where winning it would not help their big line.
6. **Avoid free moves:** do not send them to a won or full board unless rule 1 applies or every alternative is worse.

### Which cells and boards are worth more
A position lies on this many lines: centre 4, each corner 3, each edge 2. That applies twice: to cells inside a board and to boards on the big board. Prefer the centre and corner boards as targets; give up an edge board before the centre board.

### Time
Spend most of the clock on rule 2. A random timeout move can lose at once.
