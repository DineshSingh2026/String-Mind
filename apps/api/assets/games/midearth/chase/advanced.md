## Advanced: play optimally

### Exact stamina arithmetic
Runner: sprint 25/s drain, 15/s regeneration while walking. Over a 36 s round with `s` seconds of sprint: `25s <= 100 + 15(36 - s)`, so `s <= 16`. Maximum distance is about `3.6*36 + 3.2*16 = 181 m`. Sustainable duty cycle 0.375. Hunter: `25h <= 100 + 20(36 - h)`, so `h <= 18.2`, duty 0.444.

Order matters more than amount. Stamina sprinted while the Hunter is far converts to distance; stamina held converts to survival when he is near. Hold about 50 while he is beyond 28 m and heading elsewhere, then spend it across a sight break. Finish the round near zero: leftover stamina is worth nothing.

### Own pathfinding
Do not rely on the server to route around walls; plan yourself.

```
blocks = obstacles inflated by 0.8
nodes  = nav nodes + 4 corners of each inflated block (inside |x|,|z|<=32.4)
edges  = pairs whose segment misses every block
cost(u,v) = len(u,v) / pace_speed + risk(u,v)
risk = 4 s * fraction of the edge visible to the Hunter within 15 m
path = A*(me, 2.5 m disc around current checkpoint)
```
The risk weight is a starting guess; tune it from your replays. Replan every turn, and aim at the nearest point of the checkpoint disc on the way to the next leg, not its centre. This cuts 1 to 2 m per checkpoint. Some adjacent nav node pairs (for example N14-N1 or N9-N16) pass closer to a block than the character radius, so test segments yourself.

A coordinate destination reached mid-turn may leave you standing for the rest of it (not documented). If the corner is nearer than your travel for the turn, use `route` with nodes that continue the path, or aim slightly past the corner along a clear line.

### Predict the Hunter
Inside 28 m he follows a server rule: line-of-sight pursuit, otherwise intercept toward **your next checkpoint**. So:
- While hidden, he moves toward your checkpoint. You can predict where he will be in 2 s.
- If your direct line and his intercept line meet, delay or flank: approach the checkpoint from the side of the block opposite to him.
- A feint around a block works only through the sight break; he cannot be misled about which checkpoint is next.
- Never end a turn within `2.8 + 15.2 = 18 m` of him in open view unless a block lies on your next segment.

Simulate him (0.1 s steps, turn rate 8 rad/s, 7.6 m/s sprint) for the candidate destinations and reject any where he reaches 2.8 m with clear sight. Capture is checked before checkpoint completion on the same step, so a tag and a checkpoint together count as a tag.

### Checkpoint camping and how to beat it
Tag range 2.8 m exceeds the checkpoint radius 2.5 m, and you only need to touch the edge of the disc. If he waits on the far side, clip the near edge at sprint and leave toward cover. If he is sitting on it with clear sight over the whole disc, bait him: move behind a block so pursuit pulls him off, then loop back.

### Hunting from outside 28 m
Choose the destination as the best intercept, not the checkpoint by reflex:

```
for point P on the Runner's planned path (sample every 3 m):
    t_r = path_time(runner, P)        # assume his stamina cycle
    t_h = path_time(me, ring of radius 28 around P)
    first P with t_h <= t_r -> go there
else: go to his last reachable checkpoint
```
Because pursuit becomes automatic inside range, your goal is to arrive inside 28 m **between him and his checkpoint**, preferably on the long legs where cover is thinner relative to distance.

### Endgame and tie-breaks
- Equal checkpoints go to longer survival (unless both finished). Once the next checkpoint costs more time than remains, switch to maximising time-to-capture: orbit the block nearest you, keeping it on the line between you.
- As Hunter with the opponent already unable to beat your count, a late tag still matters only if checkpoints are equal: an earlier capture shortens his survival.
- Running second, compute the target exactly from `round_scores` and take the lowest-risk path that satisfies it, not the fastest.

### Verify
Replays show both positions per turn. Compare your simulated end-of-turn positions with the real ones, and correct your speed, turning and collision model before sharpening the strategy.
