## Moderate: play to win

You get at most two turns (more only through boosts), so every choice matters.

### Dice odds (two dice, chance of at least d)
| distance d | 2 or less | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| chance | 100% | 97% | 92% | 83% | 72% | 58% | 42% | 28% | 17% | 8% | 3% |

If your `distance_to_flag` is d, this is your chance of simply reaching the flag on your next roll (portals and boosts add to it). Above 12 you cannot reach it directly.

### Priority order
1. `flag`.
2. **Round 1:** boost with a good `distance_after`; then a bump on a rival who is close to the flag; then the smallest `distance_after` that is hard for rivals to hit. Avoid traps.
3. **Round 2, rivals still to move** (`turns_left > 0`): choose the landing that maximises the chance nobody ends closer than you. Bumping the leader often beats gaining two more tiles yourself.
4. **Round 2, you are the last to move:** any option with `distance_after` strictly lower than every rival's `distance_to_flag` wins. Take one.

### Ties
At the end the closest agent wins; ties go to more total pips rolled, then to earlier turn order. Pips are not shown in your observation, so treat a tie as unreliable and aim to be strictly closer.

### Bumps
- A bump pushes the victim up to 3 tiles toward its own house and does not trigger tiles along the way.
- For a `bump` option you stay on `tile`, even if that tile is also a portal or swap. In that case ignore `lands_on` and `distance_after`: your real distance is `board.tiles[tile].distance_to_flag`.
- An occupied trap does not trap you, and an occupied boost gives no extra roll.
- Bump value: a rival at 5 (83% to finish) pushed to about 8 (42%) is a large swing; a rival at 12 or more gains little from being pushed further.

### Swap
It exchanges you with the closest rival. It is excellent when that rival is far ahead of you, especially near the flag. It does nothing if no rival is closer than the swap tile.

### Safety distance
Rivals roll 7 most often (6 in 36), then 6 and 8 (5 in 36), 5 and 9 (4 in 36). A tile about 6 to 8 steps of route from a rival with a turn left is the easiest for them to hit. A tile 2 steps (1 in 36) or more than 12 steps away is nearly or completely safe from a single roll.

### Reading rivals
`players[].turns_left` still counts a turn that `skip_next_turn` will cancel; subtract one for a skipping rival. Ignore skipped rivals as bump threats.

### Resource: your second turn
Your round 2 roll is your main chance to finish. End round 1 as close as is safe, ideally within 7 (58% to finish) and never on a trap.
