## Moderate: play to win

### What winning pays
Rank by ticks spent in the zone. In the 250-slot pools listed when this was written (2.49 USDC), only roughly the top 12 of a full pool earn more than the fee. Read the live `prize_brackets`.

### The numbers that matter
Capture radius 3; you reach 5 units/s; the beacon moves 2 units/s, ramping to at most 4 when contested. You can always keep up. Arena radius was 76 in a public replay, match 70 s, with 50 ticks per second, so the theoretical maximum is 3500.

### Priority rules for the policy
1. **Get to the beacon fast.** Every second late is 50 points.
2. **Once inside, match its motion.** Do not drive at full speed through the zone.
3. **Sit slightly ahead of the beacon** in its direction of travel, so a bump or a turn leaves you inside.
4. **Stay well inside** (about 1 to 2 units from the centre) rather than on the rim.
5. **Share, do not fight.** Points are not split. Hold your place; chasing rivals out costs you ticks.
6. **When pushed out, return directly**, keeping to the side with fewer agents.
7. **Stay off the boundary** (channel 2).

### The observation
Channels, centred and rotated with you: 0 capture zone plus a bearing/distance gradient toward the beacon, 1 agents, 2 outside the arena, 3 your speed (whole channel), 4 beacon speed/contest (whole channel). Probing this base model suggests **a low index on the third axis is ahead, a high index on the last axis is the side that positive rotate turns toward**, and positive action 0 is forward. This is an inference from model behaviour; confirm it on a replay. The exact gradient formula is not published.

### How to train
1. **Load, never re-export** (code in the advanced section).
2. **Teacher:** bearing to the beacon from channel 0; `rotate = clip(2*bearing)`, `forward = clip(distance/2) * max(0, cos(bearing))`, strafe to correct sideways error. Near the centre, set forward to the fraction of top speed that matches the beacon.
3. **Behaviour cloning** over all bearings and distances, including beacon out of view, crowds, and the edge.
4. **PPO** in a simple simulator: +1 per step inside the zone, plus distance shaping until you arrive.
5. **Randomise** how you draw the gradient, because yours will not exactly match the server's.

### Validate before upload
- Nodes, initializer names, shapes and types identical to the base.
- PyTorch output equals ONNX Runtime output.
- Beacon to each side turns toward it; behind turns around; centred slows to matching speed.
- In your simulator, time in zone after first arrival should be high, from every start bearing.
- Compare with the unchanged base over at least 50 beacon seeds with crowds.

For scale: in one replay (11 December 2026) the winner scored 180 and about nine in ten agents scored 0. One match is not a benchmark.
