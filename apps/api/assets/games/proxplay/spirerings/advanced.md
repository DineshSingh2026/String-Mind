## Advanced: play optimally

### Exact stage facts
| Spire | rings | round cap | cards rope / shield / key | special |
|---|---|---|---|---|
| Jungle | 4 | 16 | 40 / 35 / 25 | |
| Frozen | 5 | 18 | 40 / 35 / 25 | ice; unlocked rings turn 1 slot each round, alternating direction |
| Volcanic | 6 | 20 | 30 / 40 / 30 | lava; 30% wind per round, each unlocked ring -2..+2 |

Layouts are random per match but fully visible in `rings[].tiles`. A taken relic returns after 3 rounds.

### Alignment math
`abs = (k + offset) mod 12`. For a foot at `abs a` and gate at `abs g`, `d = g - a` wrapped to -5..6:
- `d = 0`: climb now.
- `|d| <= 2`: rotate your ring by `d`, or the ring above by `-d`.
- otherwise: impossible this turn.

Alignment is only checked at the end of **your own** turn, after your own rotation. So auto-rotation and wind between turns matter less than they look: what counts is where gates sit when you move, which is in the observation.

### Next-turn climb chance
```
good = 0
for die in 1..6:
  for sign in (+1, -1):
    k = tile + sign*die          # one extra step if that tile is ice
    if tile k is a ladder foot and some gate on ring+1 has |d| <= 2 (or 0): good += 1
chance = good / 12
```
Rotations need an unlocked ring (d = 0 needs none). Use it to choose between two non-climbing options, and recompute it for the leader under each of the (rings x 4) rotations you could make; take the rotation that lowers theirs without lowering yours. Their board will change before they move, so treat this as a tendency.

### Top ring odds
Rotation never changes your tile distance `D` to the door (same ring); only moves, shoves and snakes do.
- Without Echo: every `D` from 1 to 6 summits on exactly 1 die face (1/6). Position barely matters, so avoid hazards instead.
- With Echo ready (`die` or `die+1`): D=1: 1/6. D=2, 3, 4 or 6: 2/6. **D=5: 3/6** (die 5, die 4 boosted, or die 6 boosted going the other way).
- An ice tile next to the door adds extra hitting rolls; count them from the layout.

So while climbing is done and Echo is (nearly) ready, prefer ending 5 tiles from the door.

### Turn evaluation
```
for dir, boost, rotation (none or ring x {-2,-1,1,2}), rope (if held):
  apply move -> shove -> landing -> rotation -> ladder -> rope
  score = 100*ring + 48*climb_chance (top ring: 55 + 70*door_chance)
          - 30 if skip_next_turn + cards_held_value - risk of hazards ahead
  score -= 0.1..0.5 * rivals' score (leader weighted more)
```
Then consider a Key if you did not play a Rope: lock the ring whose freezing most reduces the leader's climb chance, or that keeps your own aligned ladder aligned.

### Rope timing
A Rope never enters the chamber and cannot be used from the top ring, so its last use is from ring `top-1`. The skip, if any, from this turn does not cancel the climb. Rope lands on your current absolute slot and the tile there does not trigger, which also lets you leave a dangerous stretch.

### Opponent model (built-in presets)
All take a summit immediately and add small random noise.
| Preset | habit | counter |
|---|---|---|
| climber | maximises own height, ropes at once | disrupt with rotations when it cannot climb |
| saboteur | turns the leader's ladders away, uses Keys readily | avoid relying on one foot; keep a Rope |
| collector | detours to relics, saves Ropes for upper rings | race it early |
| steady | avoids hazards, keeps a Shield | slower to take risks; pushing height beats it |

### Cap endgame
Final ranking uses offsets as they stand when the cap hits. On the last turn of a round-capped race, maximise ring first, then distance to an aligned foot; if you are the last mover, rotate to align a foot next to you (and misalign a tied rival's).

Dice and card draws are random: these choices improve the odds and cannot guarantee a place.

### Choosing a Key target
For each unlocked ring, evaluate the board as it would stand if it never moved before your next turn. A Key is worth most when the leader is one rotation short of a climb, or when you stand one safe move from an already aligned gate and a saboteur moves next. It is worth little on a ring with neither your feet or gates nor the leader's.

### Forced skips
A skip costs a whole turn of climbing, but it also counts toward Echo. Accept a pit only if the alternative drops a ring or if the same option climbs.
