## Beginner: play correctly

Turn based. The dice are rolled for you; you pick one of the previewed options. Answer fast: the window is at most 10 s.

### Checklist for each window
1. `status` is `your_turn` (`observation.your_turn` true). Otherwise wait.
2. Read `observation.options` (also in `legal_actions.options`). Each entry is a legal choice with its exact result: `ends`, `collects`, `prism.fills`, `bumps`, `unlocks`, `finishes`, `overcharge`.
3. Take the first that applies: `finishes` true; `unlocks` true; `collects` not null or `prism.fills` true; otherwise the option that moves you furthest without a bad bump.
4. Send exactly that option's `choice` (and `side` for a switch) with the current `window.index`.
5. After an Overcharge you get another window: read the new dice and options.

### Valid actions
Body: `{"window": <window.index>, "action": {...}}`.
```json
{"choice":"move"}
```
```json
{"choice":"switch","side":"out"}
```
```json
{"choice":"boost"}
```

### Common invalid actions
- `boost` when the colour die is not your home colour (`you.home_colour`).
- `switch` without `side`, or a side other than `in` / `out`.
- A side with no lane there; on the Triple Ring you cannot switch across levels.
- `side` sent with `move` or `boost`.
- Extra fields such as `steps`, `lane` or `die`.
- A second, different answer in the same window, or an old window index.

### If you miss a window
Your built-in preset chooses for you and the window counts as missed. The game does not wait.

### Key facts
- Only the tile you **end** on counts. Passing a colour does nothing.
- Fill one of each colour (two of each on the Triple Ring); then reaching index 0 finishes you.
- Crossing the line with an incomplete tray does nothing: you lap again.
- A prism fills the colour shown on the colour die, if you still need it.

### Fields to read
| Field | Use |
|---|---|
| `dice.move`, `dice.colour` | this turn's roll (null when it is not your turn) |
| `you.need` | colours still missing from your tray |
| `you.finish_unlocked`, `you.tiles_to_line` | whether crossing the line now counts, and how far it is |
| `you.boost_available` | whether `boost` is legal |
| `track.lanes[].tiles` | tile colours; reread them, `track.recolour_epoch` shows when they changed |
| `players[]` | rivals' lane and index, for bumps |

### A typical decision
If one option shows `collects: null` but ends further, and another collects a colour in `you.need`, take the collecting one: distance without a full tray does not finish the race.
