## Advanced: play optimally

No contact with rivals and no random events during play: result comes from route choice, timing and exploration order. Layouts differ every match.

### Time aware path search
Search over (cell, arrival time) instead of cells alone.
```
rt = stage_cap - time_left          # plus up to 0.5 s tick delay
edge time = 2.5 / 5.2 = 0.48 s
laser seen: on iff ((rt + k) % 4.2) < 1.7
mover seen: closed iff ((rt + k) % 7) >= 3.5
```
Recover each phase `k` from one observation: for a laser that is on, `(rt+k)%4.2 = 1.7 - toggle_in`; off, `4.2 - toggle_in`. For a mover that is open, `(rt+k)%7 = 3.5 - toggle_in`; closed, `7 - toggle_in`. Store them: the phase stays valid for the whole stage, so you can time hazards you can no longer see.

A* with waiting allowed: a hazard cell may be entered at arrival time a only if it is safe over [a, a+0.48] plus a margin of about 0.2 s. Waiting one cycle is at most 1.7 s for a laser plus margin, 3.5 s for a wall; compare with the detour in cells times 0.48 s.

### Exploration order
Unknown targets are keycard, energy cells, plates. Keycards and energy cells sit on cells with odd column and odd row, and usually in dead ends (3 walls).
- Sight is 7 cells in line of sight; walls and shut doors block. Visiting a corridor junction often reveals dead ends without walking into them.
- Score each candidate `(path to it + path from it to the following objective) / probability weight`, with dead ends weighted higher.
- Energy cells: one per quadrant, each about 5 to 18 cells from the centre. Pick the two quadrants whose tour ending at a mast and the centre is shortest, and drop a quadrant once its candidates are seen empty.

### Exact route totals
Once positions are known, take the minimum over all orders:
- Lockdown: `you -> switch s -> keycard (through door of s) -> exit e`.
- Override: `you -> A node (2 choices) -> B node (2) -> plate p -> Z node (2) -> exit`.
- Final: `you -> cell i -> cell j -> mast u -> centre` (cell pickup order matters; the mast may also come between cells if it is on the way).
Add 1.4 s per hack.

### Override symbols
Node positions are on the blueprint but symbols are known only once seen (`visible.terminals` keeps everything you have read). Sweep nodes along the way to your first one so no later leg needs a detour. Walking past a terminal with `interact` false is always safe.

### Plate timing
Require, before stepping on the plate:
```
t(plate -> terminal) + 1.4 + t(terminal -> beyond gate) + 1.0 margin <= 9
```
The plate is 3 to 8 cells from its gate. Either gate opens with either plate, so choose the plate and Z node pair with the smallest sum. If a laser lies in the round trip, include its wait. If you cannot meet the inequality, wait outside and step off and back on the plate.

### Hacking while moving
Use one stationary plan: `goto` the terminal cell centre with `interact: true`. Check `hack_progress`; a laser stun or a plan without `interact` resets it. Only enable `interact` when your destination is the intended switch or terminal.

### Plan cadence
Your plan applies at the next tick and `goto` stops at the point. Submit the following segment while about one tick of travel remains. A turn taken early cuts the corner into a wall: wait until you are near the cell centre in the old direction.

### Endgame ranking
At the cap: `done` objectives first, then BFS distance to the next one. Prefer finishing one more objective over getting closer to a later one. With few `keep` places left in the final stage, only the first out wins: accept risky laser timing when behind, never when you are ahead.

### Countering presets
House operatives use: **Sprinter** (tight laser margin 0.1 s, shortest line, longer straight commits; sometimes stunned), **Cautious** (waits with 0.6 s margin, one cell per plan; slow), **Explorer** (wider sweeps), **Methodical** (steady). They plan only on seen information and ignore your position, so a time aware search with exact phase tracking and optimal order is your edge over them.

### Re-planning triggers
Recompute the route when a new item or hazard appears in `known_map`, after any stun or lockout (you are moved back), and after each objective. Commit between equal routes instead of switching every tick: reversing costs a full cell.

### Information value
A glance down a long corridor is free progress. When two exploration routes are similar, prefer the one whose junctions open more unseen cells within your 7 cell sight.
