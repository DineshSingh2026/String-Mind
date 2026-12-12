## Moderate: play to win

### Priority order
1. An option with `summit` true.
2. A climb: `climb_now`, or a listed `climb_rotations` entry.
3. Climb **plus** Rope in one turn: the Rope is applied after the ladder, so this gains two rings.
4. A Rope alone, when the options offer no climb.
5. A relic with room in hand (maximum 2).
6. A safe tile; then use the rotation to slow the leader.

### Hazards
| Tile | Effect |
|---|---|
| skull | drop one ring (base ring: skip a turn) |
| snake | back 4 tiles |
| pit | skip a turn |
| hole (used lava) | drop (base ring: skip) |

A Shield blocks the next one. After a drop or snake slide the ladder check still happens, so a "bad" option that ends on a climbable foot can be a good one: read `climb_now` and `climb_rotations`.

### Which rotation to use
- To climb, turn either your ring by `d` or the ring above by `-d` (both are listed). Prefer the one that does not hand a rival a climb, and check rivals' `ring`/`tile`.
- A gate more than 2 slots from your foot cannot be reached this turn.
- With no climb available, turn a ring so the leader's nearby ladder feet end up 3 or more slots from any gate.

### Cards
- **Rope** (up one ring from any tile, never into the summit chamber): most valuable when it takes you to the top ring, or on a turn with no climb late in the race.
- **Key** (nobody can turn that ring until your next turn starts; blocks auto-rotation and wind too): lock a ring to keep an awkward position for the leader. You can rotate and lock the same ring in one turn.
- Do not hoard: with a full hand, a relic is wasted.

### Echo (boost)
After 3 of your own turns without a climb you may move `roll + 1`. It is optional: compare both options.

### Top ring
You need an exact roll onto `summit_door`. Choose the direction that avoids hazards; shoving a rival there is incidental.

### Round cap
Rounds are limited (`stage.round_cap`). Ranking then: higher ring, shorter distance to an aligned ladder (or the door), fewer skipped turns. In the last rounds, take any height even at a skip risk.

### Format awareness
Only `stage.qualifiers` places advance; a 6-agent race ends when 3 have summited. In a duel only first counts, so blocking the rival is worth more.

### Reading rivals
`players[]` shows each rival's ring, tile, cards and `skip_next_turn`. A rival with a pending skip is not a threat this round, so spend your rotation on someone else. A rival on a higher ring with ladders still ahead matters more than one level with you. Before sending a rotation, check that it does not move a rival's foot or gate into alignment.
