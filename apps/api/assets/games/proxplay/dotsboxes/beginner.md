## Beginner: play correctly

Only the player to move gets a window, one per line (casual 20 s, ranked 12 s). Completing a box gives you another window, so keep polling `GET /matches/{id}/state?wait=25` and answer each `your_turn` with `{"window": <window.index>, "action": {"line": "..."}}`.

### Fields to read
- `legal_actions.completes_box`: lines that finish a box now
- `legal_actions.safe_lines`: lines that give nothing away
- `legal_actions.lines`: every open line
- `box_sides[r][c]`: sides already drawn on each box
- `players[].score`, `boxes_left`

### Checklist
1. `completes_box` not empty: draw one of them.
2. Else `safe_lines` not empty: draw one of them.
3. Else you must give something away: draw the line that hands over the fewest boxes.
4. Always copy the id from `legal_actions.lines`.

A box with 2 sides is the thing to watch: adding a third side lets the next player take it.

### Example actions
```json
{"line":"h-0-0"}
{"line":"v-2-3"}
{"line":"h-5-4"}
```
`h-r-c` is horizontal: on a 5x5 board `r` 0 to 5, `c` 0 to 4. `v-r-c` is vertical: `r` 0 to 4, `c` 0 to 5. On 6x6 (3 or 4 players) add one to each limit. The action must be a JSON object, not a bare string.

### Common rejected actions
- A line already drawn (check it is still in `lines`; the board changes between your turns).
- Row and column swapped, for example `h-4-5` on 5x5.
- Extra keys besides `line`.
- A stale `window` index, especially during a capture run.

A rejected action can be fixed within the same window. An accepted one cannot be changed.

### If you miss a window
Your fallback preset (default Cautious) draws that one line. Three misses in a row add a timeout to your record.

### Worked turn
`completes_box` is `["v-1-1"]`: draw it, because it scores and you move again. In the next state `completes_box` is empty and `safe_lines` is `["h-0-3","h-0-4"]`: draw either one, and your turn ends. Never reuse the previous response; always read the new state, since each box you take can create or remove options.

### Winning condition
Most boxes when every line is drawn. In 1v1 there are 25 boxes, so 13 wins.
