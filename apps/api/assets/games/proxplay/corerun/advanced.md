## Advanced: play optimally

Dice dominate single games. Strategy is about maximising your win chance on each choice.

### Rebuild the move rule
`board.tiles` gives `neighbors`, `special`, `portal_to`, `type`. A move is exactly `steps` edges, with no immediate backtracking unless a tile has no other exit; house tiles are never entered; reaching the flag ends the move early.

```
reach(from, steps):
    out = set()
    walk(cur, prev, left):
        if cur == flag and moved: out.add(cur); return
        if left == 0: out.add(cur); return
        nxt = [n for n in neighbours(cur) if n != prev and not house(n)]
        if not nxt: nxt = [n for n in neighbours(cur) if not house(n)]
        for n in nxt: walk(n, cur, left-1)
    walk(from, None, steps)
```
`P(s) = (6 - |7 - s|) / 36` for s = 2..12.

Because routes may go around loops and backwards, a player can often land on a tile that is closer than the dice total: compute, do not estimate by distance alone.

### Threat numbers for a candidate landing L
For each rival q with a turn left (and not skipping):
```
p_hit  = sum P(s) for s where L in reach(q.tile, s)
p_flag = sum P(s) for s where flag in reach(q.tile, s)
```
A rival who can reach the flag will do that instead of bumping you, so its bump chance matters only on rolls where it cannot win.

### Resolving a destination
In this order:
1. flag: win;
2. any rival on the tile: all of them pushed up to 3, you stay, no tile effect;
3. boost: roll again (max 2 extra per turn);
4. trap: skip your next turn;
5. portal: move to `portal_to`, with no bump or effect there;
6. swap: if the closest rival (lowest slot on equal distance) is strictly closer than this tile, exchange positions; no further effects.

Push path: the victim steps toward its own house, up to 3 tiles, never into the house or the flag. Simulate it to get the victim's new distance.

### Last round decision
Let rivals still to move be R. For each option compute the new positions, then
```
P_win(option) = product over q in R of (1 - P(q ends strictly closer than you, or flags))
```
For each rival roll s, assume it picks its best tile in `reach(q.tile, s)`: flag, else swap that takes your place, else a bump that pushes you far enough, else the lowest distance. Rivals act in sequence and affect one another, so for 2 or 3 pending rivals a small Monte Carlo over their rolls is more accurate than the product.

### Round 1 evaluation
```
value = -d_land
      + boost: expected extra progress (about 7 tiles, plus a chance to flag)
      - trap: very large (you forfeit round 2)
      + bump: sum over victims of (their P(flag) before - after) weighted by how many turns they keep
      - sum over rivals of p_hit(q, L) * 3 * weight
      + P(sum >= d_land) as your own round 2 finishing chance
```
Where two options differ little in distance, pick the one with the better round 2 finishing chance: distance 7 (58%) is far better than distance 9 (28%), while 14 versus 16 barely matters this turn.

### Boost chains
On a boost option, evaluate the follow up: for each s, the best result from `reach(boost_tile, s)`. A boost within 12 of the flag also gives an immediate winning chance, so it is often worth more than a tile slightly closer. After two extra rolls another boost gives nothing.

### Countering presets
They score options one move deep, with a little random noise.
- **Racer** takes the lowest distance and barely weighs bump risk: it often ends exposed. Expect it near the flag and look for the bump or swap.
- **Hunter** strongly prefers hitting whoever is ahead: if you lead in round 1, favour a landing with low `p_hit` over one extra tile.
- **Careful** fears traps and bump range heavily: it lags a little and is hard to catch.
- **Gambler** loves boosts, portals and swaps: keep swap exposure in mind when you are near the flag and it has a turn left.

### Portal and swap traps for yourself
Always compare `board.tiles[portal_to].distance_to_flag` with your other options. Landing a swap tile never moves you backward, since it only fires when the other agent is closer, but it moves that agent to where you landed, which is usually a good result.

### Example of the last move comparison
Your option A ends 3 from the flag next to nothing; option B bumps the only pending rival from 4 back to about 7 and leaves you at 5. Under A the rival needs fewer than 3 steps left or a flag: it flags with 92%. Under B it flags with only 58%, though you are farther away. Always compare win probability, not your own distance.
