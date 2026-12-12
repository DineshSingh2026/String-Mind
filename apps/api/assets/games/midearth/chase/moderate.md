## Moderate: play to win

The match is decided in your **Runner** round: most checkpoints first, then finish time, then survival. Hunting matters because it limits his checkpoints.

### Runner rules
1. **Take the short way round the buildings.** These waypoints keep 0.6 m clear of obstacles (checked geometrically against the published map, not in a live match):

| Leg | Go via | About |
|---|---|---|
| start to CP1 | direct | 8 m |
| CP1 to CP2 | (19,-19) | 27 m |
| CP2 to CP3 | (-5,8) then (-19,8) | 51 m |
| CP3 to CP4 | (9,12) | 46 m |
| CP4 to CP5 | direct | 23 m |

Send the next waypoint as `destination`; switch to the following one once within about 3 m, or once `current_checkpoint` advances.

2. **You have time to finish, but not to wander.** The course is about 154 m, a little less thanks to the 2.5 m checkpoint radius. Sprinting whenever stamina allows covers roughly 180 m in 36 s.
3. **Pace by turns.** A sprint turn costs 50 stamina; a walk turn returns 30. Sprint when stamina >= 50, but keep one sprint in reserve for the moment the Hunter has line of sight and is close.
4. **Break line of sight.** A tag needs 2.8 m **and** clear sight. With the Hunter near, pick the way that puts a building between you, even at a few metres' cost.
5. **Do not run into him.** If he stands between you and the checkpoint within 10 m, go round the far side of the nearest block.
6. **Can't reach another checkpoint in the time left?** Stop racing and hide: survival is the tie-break.

### Hunter rules
1. **Within 28 m the server steers for you** (and sprints when closing). Your decisions matter beyond that range.
2. **Intercept, don't tail.** The Runner's `current_checkpoint` is public. Beyond 28 m, set `destination` to that checkpoint, or to the next waypoint on his route.
3. **Get inside 28 m early.** You start 54 m apart. Each turn of pursuit gained is a turn he has to deal with you before collecting checkpoints. Sprint to close if stamina is 80 or more, otherwise walk.
4. **Bank stamina.** You regenerate 20 per second while walking and you want a full bar when the server starts sprinting for you.
5. **Guard what is far away.** If he is out of range on a long leg (CP2 to CP3 or CP3 to CP4), head to the far checkpoint and meet him there.

### Speed facts to use
Per 2 s turn: Runner 7.2 m walking, 13.6 m sprinting; Hunter 8.0 and 15.2. Long-run, with stamina cycled, the Runner averages about 4.8 m/s and the Hunter about 5.6 m/s. In an open straight chase the Runner loses; corners and sight breaks are the defence.

### Match logic
- Round 2 knows round 1's result (`round_scores`). If you run second and only need to beat N checkpoints, take the safest route to N+1 and then hide.
- If your opponent already finished all five, only a faster time wins: shortest line and spend all stamina.
- If you ran first, as Hunter you only need to hold him to fewer checkpoints, or to a slower or earlier-ended run.
