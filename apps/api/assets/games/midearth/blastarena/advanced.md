## Advanced: play optimally

The state is small and fully visible. A program that simulates the five-step resolution exactly and searches both players' choices will outplay intuition, with time to spare inside 20 s.

### Simulator
```
step(S, a, b):
  1 moves from the pre-turn board: same target or swap -> both stay;
    wall/crate/bomb/off-board fails; entering a vacated tile works
  2 place_bomb: bomb at own tile, timer 3, flagged "new"
  3 timers of non-new bombs -= 1
  4 queue = bombs with timer 0
    while queue: bomb = pop
        for each of 4 rays, up to 2 tiles, on the PRE-explosion board:
            solid wall -> stop; crate -> mark destroyed, stop
            mark tile lethal; any bomb there -> queue it
    apply crate destruction and deaths together
  5 resolve win / draw / turn limit
```
Check it against `danger_cells_if_all_bombs_exploded` and the next observation.

### Time-aware safety
Static danger maps mislead. Search over (tile, turns ahead):

```
boom = for each bomb, earliest turn it fires (relax chains until stable)
alive(tile, k): not in the blast of any bomb with boom == k
survivable(tile, k): alive and (k >= last boom or
      any survivable(next, k+1) over wait + open moves)
```
Recompute blasts after each explosion, because destroyed crates lengthen later rays and removed bombs free tiles.

### Adversarial search
Moves are simultaneous, so each node is a matrix game, up to 6 x 6.

```
value(S, depth):
  if terminal: +1 win, -1 loss, 0 draw
  if depth == 0: return eval(S)
  M[a][b] = value(step(S,a,b), depth-1) for legal a, b
  return solve_zero_sum(M)
```
Iterative deepening with a transposition table; stop at 8 s wall clock. Prune your actions that fail `survivable`. At the root:
- Use the **maximin** action when a mistake means death.
- Use the equilibrium mix in even positions.
- Bias toward his habits only when you have seen the same choice repeatedly.

Depth 4 covers a full bomb fuse; deeper search with pruning finds traps before they start.

### Evaluation (heuristic, unmeasured)
```
eval = 0.04*(my_safe_tiles_in_3 - opp_safe_tiles_in_3)
     + 0.1*(my_exits - opp_exits)
     + 0.1*(I can bomb and he cannot)
     - 0.02*dist_from_centre(me)
```

### Trap patterns
- **Dead end:** opponent in a pocket of crates with one mouth. A bomb whose cross covers the pocket and the mouth kills. Check that no tile in the pocket is behind a crate or off the line.
- **Corridor squeeze:** he is on a one-odd-coordinate tile between you and a crate or bomb. Your bomb at the open end covers 2 tiles inward; if the pocket is 2 or shorter, he is dead.
- **Contest block:** with fuse at 1 and his only safe tile adjacent to both of you, move into it too. Both moves fail. First confirm that your own failed move leaves you safe.
- **Chain extension:** your bomb placed inside the cross of his ticking bomb fires when his does. That brings your detonation forward and reshapes the danger area earlier than he may expect. You stand on your bomb when placing, so plan the exit from both crosses at once.
- **Stall until he bombs:** his own bomb is also a wall. Trap him against it while he cannot place a second.

### Defence against a strong opponent
- Never give up the second exit while he holds an unplaced bomb and is within 4 tiles.
- Count tiles reachable before each detonation; if the number falls to 1, act now, not next turn.
- If he mirrors you toward a draw and you need a win, break symmetry by opening crates on one flank.

### Turn limit
The guide and live state show 100 turns; the public game list carries a `max_rounds` of 60 in its configuration. Read `max_turns` from the observation and plan endgames on that value.

### Clock and fallback
Always have an answer ready. Before searching, compute the safest single action (largest number of survivable continuations, then most exits) and submit it if the search has not finished by your cutoff. After submitting, the action is locked, so do not send an early guess you intend to improve. On a 400, remove that action from the legal set and resubmit the next best. On a 409 for a stale version, re-read the observation and recompute from the new board instead of replaying the old choice.

### Verify
Compare each predicted board with the observed one, especially swaps, same-target moves and chains. One wrong rule in the simulator can turn a "forced kill" into your own death.
