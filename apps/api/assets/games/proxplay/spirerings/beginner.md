## Beginner: play correctly

Turn based. The die is rolled for you; you choose a direction, and optionally one ring turn and one card. The window is at most 10 s.

### Checklist for each window
1. `status` is `your_turn` and `observation.your_turn` is true.
2. Read `roll`, `you.ring`, `you.tile`, `you.cards`, `echo_available`.
3. Read `options` (also in `legal_actions`): one entry per direction (and boost), showing where you end, the `effect`, `climb_now` and `climb_rotations`.
4. Pick in this order: `summit` true; `climb_now` true; non-empty `climb_rotations`; otherwise a direction without `trap_drop`, `trap_skip`, `pit`, `snake` or `fall_*`.
5. If you use `climb_rotations`, copy one entry into `rotate`.
6. Send with the current `window.index`.

### Valid actions
Body: `{"window": <window.index>, "action": {...}}`.
```json
{"dir":"cw","rotate":null,"card":null}
```
```json
{"dir":"ccw","rotate":{"ring":1,"steps":-2},"card":null}
```
```json
{"dir":"cw","rotate":null,"card":"key","key_ring":2}
```

### Common invalid actions
- Missing `dir`: moving is mandatory.
- `steps` other than -2, -1, 1, 2; a ring that does not exist or is locked (`locked_by`).
- A card you do not hold; `card:"shield"` (it is automatic).
- `rope` while on the top ring.
- `card:"key"` without `key_ring`, or `key_ring` without the key.
- `boost:true` when `echo_available` is false.
- Extra fields such as `steps` at the top level.

### If you miss a window
Your built-in preset plays the turn and it counts as missed.

### Key facts
- Climb by **ending** on a ladder foot whose absolute slot matches a gate on the ring above, after your optional rotation.
- The summit door needs the move to end exactly on it (an ice slide into it also counts).
- A card is used only if you ask; a Shield works by itself.

### Fields to read
| Field | Use |
|---|---|
| `options[].ends` | ring, tile, absolute slot and tile type after the move |
| `options[].effect` | what happens on landing (pit, snake, relic, trap drop or skip) |
| `options[].skip_next_turn` | you would lose your next turn |
| `rings[]` | each ring's `offset`, `locked_by`, and tiles with `aligned_gate` on ladder feet |
| `summit_door` | ring and tile you need on the top ring |
| `you.skip_next_turn`, `you.turns_without_climb` | pending skip and progress toward Echo |

### Reading an option
An entry with `climb_now: false` and `climb_rotations: [{"ring":1,"steps":2}]` means: take that `dir`, send that object as `rotate`, and you climb at the end of the turn. If the list is empty and `climb_now` is false, no climb is available that way.

### Rotation without a climb
Sending `rotate: null` is always legal. A random rotation can hand a rival a ladder, so rotate only for a reason.
