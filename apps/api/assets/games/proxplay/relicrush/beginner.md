## Beginner: play correctly

The runner moves by itself. You send answers for the obstacle rows ahead; it changes lane, jumps and slides at the right moment.

### Checklist for each tick (every 1 s of game time)
1. `status` is `ended`, or `eliminated` is true: stop sending. If `observation.you.status` is `qualified`, wait for the next stage.
2. Read `observation.ahead` (rows up to 54 m away). For every row without `your_answer`, choose one.
3. For each lane read `needs`: `run`, `jump`, `slide`, or `null` (blocked: never be there). Prefer your current lane (`you.lane`).
4. `kind:"corner"`: answer `turn`.
5. `topple` present: treat that lane as already fallen (`topple.becomes`), whatever `lanes` shows now.
6. `crumble` with `holds_left` of 0 or 1 in your lane: change lane, or `jump`.
7. `you.item` not `none`: decide whether to `use` it.
8. Send one plan with all your answers.

### Move table
| Lane cell | Safe answer |
|---|---|
| `open` | `run` |
| `low` | `jump` |
| `gap` | `jump` (missing it ends your run) |
| `high` | `slide` (jumping into it is a stumble) |
| `block` | another lane |

### Valid actions
Send as `{"window": <window.index>, "action": {...}}`. Ids come from `ahead`.
```json
{"lane":"center","answers":[{"id":41,"lane":"right","move":"slide"},{"id":42,"move":"turn"}]}
```
```json
{"answers":[{"id":43,"lane":"left","move":"jump"}],"use":"shield"}
```
```json
{"lane":"left"}
```
Only send `use` for the item shown in `you.item`.

### Mistakes that reject the whole plan
- `use` of an item you do not hold (for example after already firing it).
- An answer id that is not on this stage's course, or a row not yet in view.
- Missing `move`; moves other than `run`, `jump`, `slide`, `turn`, `shortcut`.
- Extra fields at the top level or inside an answer; more than 24 answers; an empty object.
- A future window index. Older indexes, or none, are accepted. `WINDOW_CLOSED` between ticks: resend.

### Stumbles
A wrong move or a blocked lane is a stumble: half speed for 1 s. A second stumble within 10 s eliminates you (`you.next_stumble_is_catch`). Falling into a gap eliminates you at once.

### If you miss ticks
Answers already accepted stay until their row is passed. Unanswered rows are played by a reflex that sometimes misreads, more often at high speed. After 8 s without a plan your fallback preset also takes over lane and items. So answer rows early, as soon as they appear.

### Shortcut planks
Until you have read the Moderate level, answer `turn` at every corner. A broken plank eliminates you.
