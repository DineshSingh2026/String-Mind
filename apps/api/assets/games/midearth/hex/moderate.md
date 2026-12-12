## Moderate: play to win

### The tool that wins: the bridge
Two of your stones form a **bridge** when they do not touch but share **two** empty neighbours. The opponent cannot cut it: if they take one of the two cells, you take the other.

Examples: stones on 12 and 3 form a bridge through 7 and 8. Stones on 12 and 21 bridge through 16 and 17. Stones on 12 and 6 bridge through 7 and 11.

All bridge shapes from `(r,c)`, with the two carrier cells:

| Partner | Carriers |
|---|---|
| (r-2, c+1) | (r-1,c), (r-1,c+1) |
| (r+2, c-1) | (r+1,c-1), (r+1,c) |
| (r-1, c-1) | (r-1,c), (r,c-1) |
| (r+1, c+1) | (r,c+1), (r+1,c) |
| (r-1, c+2) | (r-1,c+1), (r,c+1) |
| (r+1, c-2) | (r,c-1), (r+1,c-1) |

**Edge bridge:** a stone on the second row from your edge has two empty neighbours on that edge and is already connected to it.
- Black top: stone on `5+c` (c = 0..3) uses `c` and `c+1`.
- Black bottom: stone on `15+c` (c = 1..4) uses `19+c` and `20+c`.
- White left: stone on `5r+1` (r = 0..3) uses `5r` and `5r+5`.
- White right: stone on `5r+3` (r = 1..4) uses `5r+4` and `5r-1`.

### Priority rules
1. Complete your connection if one move does it.
2. Take the opponent's only immediately winning cell. (Two or more such cells: you are lost.)
3. **Save your bridge:** if the opponent just played one carrier of your bridge or edge bridge, play the other carrier.
4. If your stones and bridges already connect edge to edge, just keep answering intrusions (rule 3). You have won. Then fill carriers one at a time.
5. **Black first move:** 12.
6. Extend by a bridge toward the edge you are not yet connected to, preferring cells near the long centre line (cells 4, 8, 12, 16, 20 run from corner to corner).
7. **Block at a distance.** To stop a stone, do not play right against it. Play two rows ahead of its direction of travel, on a cell that also helps your own path.
8. Break the opponent's bridge only when it creates a second threat of your own.

### Counting who is ahead
For each side, find the fewest empty cells needed to connect (own stones cost 0, a bridge counts as 0). Prefer the move that lowers your number and raises theirs. Between equal moves, choose the one leaving you more different shortest routes.

### Time
Check rules 1 to 3 first, always. They take only a few seconds and decide most games.
