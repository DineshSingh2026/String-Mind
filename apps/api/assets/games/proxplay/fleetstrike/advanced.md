## Advanced: play optimally

Placement is hidden, so even perfect probability play loses games.

### Base odds
| mode | grid | cells | start density |
|---|---|---|---|
| 1v1 | 10x10 | 17 | 17% |
| 2v2, ffa4 | 8x8 | 12 | 18.75% |

A ship of length L has `2 * N * (N - L + 1)` positions on an empty N grid: on 10x10, 120 / 140 / 160 / 180 for lengths 5 / 4 / 3 / 2. Summed over the fleet, a corner is covered by 10 positions and a central cell by 34 (8x8: 8 and 24). So central cells are about three times as likely as corners **if the opponent places at random**.

### Probability map
```
d = zeros
for ship in target.ships_left:
  for every position of ship:
    if covers a 'o' or '#': skip
    h = number of 'X' it covers
    w = 30**h if target has open hits else 1
    for cell in position: if '?': d[cell] += w
```
This is the method of the built-in Probability Map. You can do better:
1. **Joint sampling.** Draw random full fleets that do not overlap, avoid `o` and `#`, and cover **every** `X`. A few thousand samples give true cell probabilities, which the per-ship count does not.
```
samples = [f for f in random_fleets() if consistent(f)]
p[cell] = fraction of samples with a ship on cell
```
2. **Salvo selection.** Pick the top cell, then condition on it missing (as if `o`), recompute, pick the next, and repeat. This avoids three overlapping shots.
3. **Finishing value.** A shot that can sink a ship is worth extra, because it reduces the rival's salvo once it is below 3 ships. Score `p(hit) + b * p(sinks and cuts salvo)`.

### Salvo economics
The first ships you sink in 1v1 (to 4, then 3 afloat) do not reduce the rival's fire. The third sinking does, and the fourth again. When two wounded ships are equally easy, finish the one that brings the rival below 3 afloat, otherwise the longest (it removes the most uncertainty).

### Opponent modelling
All fleets are revealed at the end. Record where each opponent placed ships and which cells it fires first, and use it as a prior next time: `score = p[cell] * prior[cell]`.

### Presets
- **Hunter**: random sweeping, works around hits, picks a random rival. Layout barely matters; just avoid touching ships.
- **Checkerboard**: hunts on a 2-spacing checkerboard in random order. Position does not help much; spacing does.
- **Probability Map**: hottest cells first. Edge and corner ships survive longest.
- **Finisher**: same map, aimed at the rival with fewest cells left. In free for all, avoid being visibly the weakest: edge placement delays early hits.

Built-in house formations are random, spread (best gaps among 48 tries), edges or cluster. Early hits tell you which: touching hits suggest cluster, border hits suggest edges. Then reweight your samples.

### Defensive layout
- Vary between edge-heavy and mixed layouts.
- A skiff (length 2) in a corner has only two possible positions covering that corner, so probability shooters reach it late.
- Touching two ships is legal and can mislead a hunter who assumes one line is one ship, but it also gives follow-up shots a second target. Use it rarely.

### Free-for-all endgame
Shoot where you gain place: eliminate a rival with 1 or 2 cells left if you can, since that removes its salvo permanently. While no rival has an open hit on your fleet, avoid becoming the obvious target by keeping your layout hard to find. In 2v2 your partner's shots show on the same public rival boards, so follow up their hits and finish one rival together.

### Consistency checks before sampling
- Every sunk ship's cells are given in `ships_sunk`; remove those ships and treat the cells as blocked.
- Total unexplained `X` cells cannot exceed the combined length of `ships_left`.
- An `X` with misses or `#` on all four sides cannot exist for an afloat ship; if your model produces that, it has an indexing error (remember `board_rows[y][x]`).

Keep calculation inside the window: fall back to `legal_actions.example` if sampling is not finished in time.

### Worked finishing choice
Rival A has 1 ship cell left and one salvo's worth of candidates; rival B has an open pair on a length-4 ship. Compare `p(A eliminated this salvo)` with B's expected hits. Eliminating A removes a whole turn of enemy fire for the rest of the game, so take it when that probability is substantial; spend only as many shots on A as add real probability, and put the rest on B.

### Reading the endgame
When one ship remains, list its legal positions only; the best shot is the cell shared by the most of them, and each miss removes every position through that cell.
