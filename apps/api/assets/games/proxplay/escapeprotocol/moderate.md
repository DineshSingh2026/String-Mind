## Moderate: play to win

Stages end when `keep` operatives escape, so speed matters; otherwise ranking is objectives done, then shortest path to your next objective.

### Path first
`known_map` shows every wall, door, switch, terminal and exit from the start. Run a shortest path search (BFS) on it every time your objective changes.
- Blocked: `#`, `D`, `G`, `X`.
- Passable: `.`, `,`, `O`, `g`, `E`, `H`, and items.
- Add extra cost for `L` (about 2 to 3 cells) and `M` (about 4 to 5).

Only contents of `,` cells are unknown: items, lasers, moving walls, plates.

### Movement
Speed 5.2 m/s, about one cell per 0.5 s. Send `goto` to the end of the current straight run, and send the next one before you arrive, or you stand waiting.

### Lasers and moving walls
- Laser: on 1.7 s of 4.2 s. Enter only if `on` is false and `toggle_in` exceeds your time to get out of the cell (about 0.5 s per cell, plus 0.35 s margin). If hit: 1.6 s stun and back to your last safe cell.
- Moving wall: closed 3.5 s of 7 s. Closed on you: pushed back, 1 s stun. A route with every moving wall closed always exists, so detour if the wait is longer.

### Objective rules
- **Lockdown:** one switch is enough. Pick the one minimising walk to switch plus walk to its door (`switches[].door` names it). Search the dead ends inside `facility.vault` for the keycard.
- **Override:** clues give the full order. "Z must be hacked last" and "A comes before B" means A, B, Z. Either twin of a symbol counts; hack each symbol once. A wrong hack locks you 4 s and resets progress to 0.
- **After the third override hack send `interact: false`.** Any further hack counts as wrong and wipes your progress.
- **Final:** choose the two cells and the mast that give the shortest total route ending at the centre.

### Plate gates (Override)
Each last symbol node is a dead end behind a gate. Step onto a `p` cell, then you have 9 s (`you.plate_open_for`) to get through, hack and **get back out**. If the gate shuts with you behind it, there is no plate inside. Do not start unless you have time for the round trip. Standing on the plate does not refresh it; step off and on.

### Time budget
Stage caps: 85, 70, 90, 110 s. If you will not escape, still complete one more objective and move toward the next: both improve your rank.

### Rivals
`scoreboard` shows who has escaped. Compare with `keep`: when only one or two places remain, accept tighter laser timing; when many remain, avoid stuns.

### Interacting efficiently
Send one plan with `goto` the switch or terminal and `interact: true`; it presses or hacks on arrival. A switch is instant. Watch `you.hack_progress` for a terminal, then change plan as soon as `override_progress` or `uplink_hacked` updates.
