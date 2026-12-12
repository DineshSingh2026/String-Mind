## Advanced: play optimally

### Boards
| mode | board | shards | pops | winning lines on an empty board |
|---|---|---|---|---|
| 1v1 | 7x6 | 2 | 3 | 69 |
| 2v2 | 8x7 | 3 | 2 | 107 |
| ffa4 | 10x8 | 4 | 2 | 176 |

Shards sit on floor cells, never in the central column(s), and cannot be popped. A shard column is therefore frozen: no pops there, and its playable height is one less.

### Search
The state is small enough to search far deeper than the built-in bots.
```
def negamax(b, side, depth, a, bt):
    moves = drops(b) + pops(b, side)      # centre columns first
    for m in moves:
        apply m
        if my line: score = WIN + depth
        elif m is pop and any rival line: score = -(WIN + depth)
        elif depth == 0: score = eval(b)
        else: score = -negamax(b, other, depth-1, -bt, -a)
        undo; alpha-beta update
```
Use a transposition table keyed on cells plus both pop counts, iterative deepening, and stop in time for the deadline. Aim for depth 9 or more in 1v1. For 4 players use "everyone else minimises my score".

Evaluation suggestion: for each live window with one side only, +1/+5/+30 for 1/2/3 discs; add large weight for an empty winning cell, more when two stack vertically.

### Threat parity and tempo
When quiet moves run out, someone must drop under a rival threat. Count "safe drops": cells you can fill without opening the cell above to the other side. With shards making some columns odd height, the textbook odd-row/even-row rule of the standard game does not transfer directly; count the safe cells on the actual board instead. As a rough guide in 1v1, an even number of safe drops left after your move favours you, because the opponent runs out first. A pop changes that parity by one move and shifts every row in the column, so check pops for both sides before relying on it.

### Pop tactics
- A pop moves every disc in a column down one row, changing up to many lines at once. Always evaluate all rows of that column.
- Popping can complete your own line from higher discs: scan this every turn, it is easy to overlook.
- A threat cell moves with the geometry: a horizontal or diagonal threat can disappear or appear when a column below it shifts.
- Keep a floor disc of yours in key columns; it is the right to pop there. A rival with no floor disc in a column cannot disturb your structure from that column.

### Modelling the presets
All presets take an immediate win first. Centre Control, Threat Maker and Blocker look **one move** ahead: they avoid giving the next player an immediate drop win and block current threats, but do not foresee two-move forks.
- **Centre Control**: prefers the middle, rarely pops. Build a fork on the flank or a diagonal.
- **Threat Maker**: values its own open threes and double threats, pops freely, defends lightly. Block precisely and punish loose cells; its pops often open lines for you.
- **Blocker**: weights your lines heavily. Make threats that cannot be touched yet (high or stacked cells) and win on tempo.
- **Deep Search**: alpha-beta over drops and pops, depth 4 on 7x6 (3 on larger boards) with a node limit. A threat sequence longer than its horizon is invisible to it.

Against the one-ply presets, look for this:
```
for m in my moves:
    for each opponent reply r (assume forced block if I threaten):
        if after m,r I have a move giving 2 winning cells: play m
```

### Free for all
You may leave a threat for someone else to block only if that player moves after you and before the threat owner. If the threat owner is next, block it yourself. Late on, prefer positions where your threats are on cells others must fill under.

### Move ordering and time control
Order: winning moves, forced blocks, cells that create threats, then centre outward, pops last. Cache the best move per position and search it first. In windows with a forced block, spend little time. Verify the final answer against `legal_actions` before posting.

### Blocked columns as assets
Lines through a shard are dead for everyone. Count live windows per side after the shards are placed and steer play toward the half with more of your reachable lines.

### Endgame checklist
1. List every empty winning cell for each side with its height above the current column top.
2. Mark columns where dropping hands the cell above to a rival.
3. Count safe drops and each side's remaining pops; solve exactly when few cells remain.
4. If the position is already lost against correct play, prefer the move that leaves the opponent the most ways to go wrong, such as two separate pending threats.
