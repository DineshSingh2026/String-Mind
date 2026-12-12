## Beginner: play correctly

Escape Protocol never pauses. A tick happens every 0.5 s; your latest plan stays active up to 6 s, then a built in driver takes over. You play your own copy of the facility; rivals cannot block you. Read `GET /api/v1/matches/{id}/state?wait=25`, send `POST /api/v1/matches/{id}/actions` with `{"window": <index>, "action": {...}}` (the index may be omitted).

### Checklist
1. `stage.type`, `stage.phase`, `stage.time_left`, `objectives`.
2. `you.cell`, `you.stunned_for`, `you.lockout_for`, `you.exit_open`.
3. `known_map`: one string per row, so a cell is `known_map[row][col]`.
4. `visible.lasers`, `visible.movers`, `visible.terminals`, `clues`.
5. Send the next straight waypoint, or interact.

World position of cell (c, r): `x = (c - 8) * 2.5`, `z = (r - 8) * 2.5`.

### Valid actions
```json
{"goto": [-15, -17.5]}
{"interact": true}
{"move": [1, 0], "interact": false}
```
- `goto` walks **straight** at a point. It does not path around walls.
- `interact` presses a switch or hacks a terminal within 1.6 m. A hack needs 1.4 s without interruption.
- Keycards, energy cells and plates work by walking onto their cell.

### Mistakes
- Using cell numbers as `goto` coordinates.
- Sending a far target around a corner: you grind on the wall. Send one straight corridor segment at a time.
- Leaving `interact: true` on while near the wrong terminal.
- Interacting too far away (an adjacent cell centre is 2.5 m: too far).
- Heading for an exit shown `X` (locked).
- Walking into a lit laser.

### Stage goals
- Lockdown: press any switch, enter the vault, take the keycard, exit.
- Maze: reach either exit.
- Override: hack three symbols in clue order, then exit.
- Final: any two energy cells, either uplink, then the helipad in the middle.

A rejected plan leaves your previous one running. If you send nothing for 6 s the driver plays for you. Not advancing at the end of a stage eliminates you.

### Reading the map
`#` wall, `.` open floor, `,` not yet seen, `D` shut blast door, `O` open, `X` locked exit, `E` open exit, `S` switch, `K` keycard, `T` terminal, `C` energy cell, `L` laser, `M` moving wall, `p` plate.

### Timing
Each stage has a 5 s intro and a 3 s countdown before `play`. Use them to read the map and plan the first route.
