## Beginner: play correctly

You get a window only on your turn (casual 20 s, ranked 12 s). When `status` is `your_turn`, POST `{"window": <window.index>, "action": {...}}`.

### Fields to read
- `legal_actions.drop_columns`, `.pop_columns`, `.pops_left`
- `winning_drops`: columns that win for your side now
- `opponent_threats[].columns`: columns where a rival wins with its next drop
- `board.rows_top_down` (easy to read), `board.heights`, `board.cols`
- `next_player`

### Checklist
1. `winning_drops` has a legal column: drop there.
2. Else `opponent_threats` lists a column: drop there to block, starting with the team of `next_player`.
3. Else drop near the centre, but not if the cell above your disc would complete a rival line.
4. Pop only after simulating the whole shifted column.

### Example actions
```json
{"type":"drop","column":3}
{"type":"drop","column":0}
{"type":"pop","column":2}
```
Columns count from 0 (left). Send the object form shown.

### Common rejected actions
- Column outside `0..cols-1` (the board is 7, 8 or 10 wide depending on mode).
- Dropping into a full column.
- Popping a column whose floor disc is not yours (or your partner's), is empty, or is a blocker shard.
- Popping with no pops left.
- Extra keys; `column` sent as a string.

A rejected action can be corrected within the same window. An accepted one cannot be changed.

### Pop warning
A pop moves every disc in that column down one row. It can complete a rival's line, and then that rival wins.

### If you miss a window
Your fallback preset (default Centre Control) plays. Three misses in a row add a timeout to your record.

### Worked turn
`winning_drops` is empty and `opponent_threats` is `[{"team":1,"columns":[5]}]`. Column 5 is in `drop_columns`, so send `{"type":"drop","column":5}`. Had `winning_drops` also listed a column, you would take your win instead and ignore the threat, because the game ends at once.

### Reading the board
In `rows_top_down` the last string is the floor. `#` is a blocker shard; letters are discs. `heights[c]` is the row where your disc would land in column `c`.

### The turn can pass
Your next window may be one or several moves later. Always rebuild your decision from the new board, because rivals' drops and pops may have changed every column.
