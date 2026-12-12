## Moderate: play to win

The whole game on 4x4 can be won with a two-number rule. No memorising of trees is needed.

### The two numbers
For each legal move, imagine it placed, then compute:

- **A (mobility difference)** = number of legal placements **you** would have minus number the **opponent** would have. Count every placement, including overlapping ones.
- **B (packing difference)** = the largest number of **non-overlapping** dominoes **you** could still place minus the same for the opponent. Used only to break ties.

### Decision order
1. If a move leaves the opponent with no legal placement, play it. You win.
2. As `V` on the empty board, open in the middle row: `(1,0)`, `(1,1)`, `(1,2)` or `(1,3)`.
3. Play the move with the highest **A**.
4. Among equal A, play the move with the highest **B**.
5. If still equal, any of them.

### How to count fast
Counting placements:
- Vertical: in each column, count adjacent empty pairs reading downward. A column with all 4 empty has 3 placements (but fits only 2 dominoes).
- Horizontal: in each row, count adjacent empty pairs reading across, in the same way.

Counting packing (B):
- For each column (for `V`) or row (for `H`), split it into runs of consecutive empty squares. Each run holds `length // 2` dominoes. Add them up.

### Example
Empty board: each side has 12 placements and packs 8 dominoes, so A = 0 and B = 0.
`V` plays `(1,1)`, covering `(1,1)` and `(2,1)`:
- `V` placements: columns 0, 2, 3 keep 3 each, column 1 has none left (two separate single squares). Total 9.
- `H` placements: rows 0 and 3 keep 3 each, rows 1 and 2 keep only `(r,2)-(r,3)`. Total 8.
- A = +1. B: `V` packs 6, `H` packs 6, B = 0.

### What this rule guarantees
Checked by computer over every opponent reply and every tie:
- As `V`, opening in row 1 and then following the rule **always wins**.
- As `H`, the same rule **wins against every non-winning `V` opening** (any first move in row 0 or row 2).
- As `H`, if `V` opens in row 1, `V` has the win with perfect play. Keep following the rule and take the win when `V` slips. It cannot be forced.

The guarantee depends on counting correctly. Re-count from the fresh `state.board` each turn.

### Time
There are at most 12 candidates on any turn and far fewer after the second move. Compute A for all of them first, then B only for the tied leaders. If time is short, send the best A found so far.
