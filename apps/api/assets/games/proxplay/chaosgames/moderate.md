## Moderate: play to win

You only need to be inside `round.keep`. Survive first.

### Movement numbers
Run 6 m/s. Jump: about 1.5 m high, 4.5 m long, 0.75 s in the air. Dive: 10.5 m/s for 0.45 s. A hit stuns for 0.6 s and throws you.

Round time for schedules is the stage cap minus `time_left` (caps: Dash 80 s, Tower 95 s, Grand 95 s).

### Obstacle Dash
1. Keep `auto_jump: true` and aim `goto` far ahead (`course.finish_z`).
2. Spinning bars: auto jump handles them.
3. Gaps: approach at full speed, lined up with where the next platform will be about 0.8 s later. If not lined up, stop at least 1.5 m short of the edge, then run.
4. Hammers cannot be jumped: predict `x` from `x`, `velocity_x` and pass on the side away from it, or wait.
5. Sliding walls move in mirrored pairs: when the middle is closed, the outer edges open, and the reverse.

### Tower Climb
Each level is 1.25 m higher; you land about 0.53 s after jumping. Platforms orbit and their motion is not carried into your jump, so jump toward where the target disc will be in half a second. Ring floors with sweeper arms are checkpoints. Falls only cost time: take sensible risks.

### Chaos Arena
- **Floor Is Lava:** stay on `solid`. Leave a `warning` tile at once; it turns to lava within 1.6 s.
- **Falling Tiles:** a tile drops 1.4 s after you first stand on it. Keep moving to adjacent `solid` tiles (about 3 m apart), never back.
- **Push Clash:** outer rings drop at 6, 11 and 16 s. Move inward when `warning`. Push only a rival who is farther from the centre than you.

### Grand Chaos
- Keep `auto_jump: true`.
- Stand 4 to 7 m from the centre early; the arm passes quickly enough to jump there. Move inward before the outer ring drops at 35 s (radius 9.5) and the middle at 65 s (radius 5).
- A second low arm joins at 15 s; a high arm at 45 s. Auto jump does not handle the high arm: dive under it.
- Push when `push_ready`, a rival is within 1.6 m ahead and you are on the inner side.

### Opponents
Use `others`. Do not stand between a rival and the edge. A time cap in arenas ranks survivors by closeness to the centre, so drift inward when the clock is low.

### Resources
Dive and push are the only cooldowns (2.8 s and 2.4 s). Keep dive ready once high arms are active, and do not dive near an edge: it carries you about 4.7 m. Remove `dive` and `push` from later plans once used.

### Stage priorities
In Dash and Tower, only your finishing position inside `keep` matters, so take the safe line once you are well placed and take shortcuts only when `qualified` is close to `keep` and you are behind.
