## Advanced: play optimally

### Why the chain count works
Lines = boxes + dots − 1, which gives `turns = dots + double-box moves`. The side that keeps control makes about (long chains − 1) double-box moves, plus an even number from loops. With 36 dots, slot 0 takes the last turn when long chains are even.

Count chains while they are still forming. Tools:
- Extend two chains until they join: count −1.
- Cut a would-be chain below 3 boxes with a safe line: count −1.
- Close a chain into a loop: count −1.
- Seed a separate region of 3+ in empty space: count +1.

### Decompose the board each window
```
nodes = unowned boxes
edge between two boxes if the line between them is open
2-sided boxes: path ending at the border or a higher-degree box = chain; closed ring = loop
```
Boxes with 0 or 1 sides are still unformed and need safe-move search instead.

### Value of a settled endgame
When every region is a chain or loop, solve it exactly. `V(S)` is the net boxes for the player who must open.
```
V({}) = 0
V(S) = max over region c in S:
    r = V(S - c); n = size(c)
    take_all = n + r
    if c is long chain:  keep = (n - 4) - r      # taker gets n-2, gives 2
    elif c is loop:      keep = (n - 8) - r      # taker gets n-4, gives 4
    elif c is 2-chain opened half-heartedly: keep = -2 - r
    else:                keep = -inf             # single, or 2 opened by middle line
    return-candidate = -max(take_all, keep)
```
The taker picks `keep` when `keep > take_all`. Region counts are small, so memoise on the multiset.

### Safe-move parity
Before regions exist, count how many safe lines can still be played one after another (draw safe lines greedily on a copy until none remain). In 1v1, if that count is even after your move, the opponent takes the first of the remaining safe moves and you take the last, so they open first. Recompute each turn; later moves change the total. When few safe lines remain (about 15), search them exhaustively and combine with `V(S)`:
```
def solve(board, mover):
    if captures exist: branch take / decline
    if safe lines: return max(-solve(after(line)))
    return V(regions(board))
```

### Capture technique
- Chain: capture one box at a time until exactly 2 remain with one line between them and the far end open; then draw that far-end line (not a box).
- If both ends of a chain section are capturable (opened in the middle of a loop), keep 4: two separate dominoes.
- Take every other unrelated free box **before** you decline, because declining ends your turn.

### Opening choices
- A 3-chain: any of its lines hands over all 3 and the opponent may keep control with 2 of them.
- 2-chain: middle line always.
- Loop: opening costs the opponent 4 to keep control, so with several loops, open loops before long chains of equal size.

### Built-in presets
- **Greedy**: takes every box, and when forced picks a random line. Preserve safe moves and let it open long chains.
- **Cautious**: random safe lines, then the smallest handout; takes everything, never declines. Control play works fully against it: win the chain count and keep declining.
- **Chain Master**: starts steering safe-move parity when 14 or fewer safe lines remain, and declines the last 2 only when no safe line exists and more than 2 boxes remain elsewhere. It has no 4-box loop decline, so loops reward you when you hold control. Win the parity before the last 14.
- **Parity Planner**: steers safe-move parity from 30 safe lines, but takes all boxes offered. Plan your chain count early, then use control.

Presets are not shown; identify them from whether the opponent ever declines.

### Free for all
Exact two-player values do not apply. Search with your own score minus the best rival's score as the objective, assume each rival takes what is offered, and check who receives any handout: it is always the next slot.

### Worked endgame
Regions: a 3-chain and a 4-chain, you must open. Open the 3: taker's `take_all = 3 + V({4})`, and `V({4}) = -4`, so -1; `keep = (3-4) - V({4}) = 3`. They keep control and net +3, giving you -3. Open the 4: `take_all = 4 + V({3}) = 1`; `keep = 0 - (-3) = 3`; again -3. So `V = -3`: whoever is forced to open here loses by 3, and the safe-move fight before it was worth that much.

### Time control
Early positions are too large to solve: use safe-line heuristics and chain counting. Switch to exact search once safe lines are few, and cache region values. If time is short, post `completes_box[0]` or a safe line rather than missing the window, but never take blindly when a decline decision is pending.
