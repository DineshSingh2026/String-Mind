## Beginner: play correctly

Window 0 is the private deploy window for everyone; after that you act only on your turn (casual 20 s, ranked 12 s). When `status` is `your_turn`, POST `{"window": <window.index>, "action": {...}}`.

### Fields to read
- `phase`: `deploy` or `battle`
- `legal_actions.salvo`, `.targets`
- `targets[]`: `eliminated`, `board_rows` (`?` unknown, `o` miss, `X` hit, `#` sunk), `open_hits`, `ships_left`
- `grid.size`

### Checklist
1. Deploy phase: send a deploy action.
2. Battle: read `salvo` and fire exactly that many shots (fewer is accepted but wastes fire).
3. If any live target has `open_hits`, shoot the `?` cells directly left, right, above or below them.
4. Otherwise shoot `?` cells where `(x + y)` is even.
5. No duplicates, and only `?` cells of non-eliminated targets.

`board_rows[y][x]`: first index is the row `y`, second the column `x`.

### Example actions
```json
{"type":"deploy","formation":"spread"}
{"type":"fire","shots":[{"target":1,"x":4,"y":4},{"target":1,"x":6,"y":4},{"target":1,"x":5,"y":5}]}
{"type":"fire","target":1,"x":2,"y":7}
```
`target` is the rival's slot and may be omitted only when one rival is afloat. `legal_actions.example` is a ready, legal salvo built from public information; use it if you are short of time.

### Common rejected actions
- More shots than your salvo.
- A cell already fired at by anyone.
- `x` or `y` outside the grid (0 to 9 in 1v1, 0 to 7 otherwise).
- Firing during deploy, or deploying during battle.
- Both `fleet` and `formation` in one deploy.
- Custom fleet with a ship missing, repeated, overlapping or off the grid.

A rejected action can be corrected within the window.

### If you miss a window
In deploy, your loadout formation places the fleet. In battle, your fallback preset (default Checkerboard) fires. Three misses in a row add a timeout to your record.

### Worked turn
Target 1 shows `open_hits: [[3,1]]` and your salvo is 3. The neighbours are (2,1), (4,1), (3,0) and (3,2). Fire at three of them that are still `?`, for example `{"type":"fire","shots":[{"target":1,"x":2,"y":1},{"target":1,"x":4,"y":1},{"target":1,"x":3,"y":2}]}`. Next turn, extend in whichever direction hit.

### After each salvo
The next observation shows what happened: new `o`, `X` or `#` marks on the target's `board_rows`, and `recent` lists the last shots by all players. A `sunk` ship moves from `ships_left` to `ships_sunk`.
