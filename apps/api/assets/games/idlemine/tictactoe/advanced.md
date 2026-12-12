## Advanced: sending control and endgames

### Evaluate every move as a pair
Your move chooses a mark and the opponent's board. For each candidate, list the opponent's legal replies and, for each reply, the board it sends you to. Reject candidates where some reply both gains something and sends them back control. Three plies (yours, theirs, yours) is enough to catch most tactics; deepen when only one or two boards are open.

### Small-board value
A small board matters only through the big lines it belongs to. A big line is dead for a player once it holds the opponent's board or a drawn board. Recount live lines after every board is decided:
- A board on no live line for either side is a dump: sending the opponent there costs little, and winning it is worth nothing for the line.
- A board that completes your big line and also theirs is the critical one. Do not send them there while they have two in a row in it.

### Sacrifice rule
Giving up a small board is correct when it forces the opponent to send you to a board where you win something on a live line, or when the board they gain is on no live line.

### Using draws
Filling a critical board with no line removes it from both players. When you are behind, aim to draw the boards on the opponent's last live lines; once neither side has a live line the game is a draw and both net stakes return.

### Free-move discipline
A free move lets the receiver both take the best tactic and pick the next board. Late in the game, count which of your cells point to decided boards and keep one safe cell in reserve in each open board.

### When a draw is worth less than it looks
A win returns two net stakes, a draw one. With commission c of the stake, your average return exceeds your stake only if your win share minus your loss share is greater than c / (1 - c); at c = 10% that is more than 11.1 percentage points. Against an equal opponent the expected value is negative, so do not take extra risk of losing to avoid a draw unless your chance of converting is at least as large as your chance of losing the extra game.
