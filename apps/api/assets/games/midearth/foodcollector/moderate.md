## Moderate: play to win

### What winning pays
Rank decides. In the 250-slot pools listed when this was written (2.49 USDC), a full pool pays rank 1 about 49% of the pool, but only roughly the top 12 earn more than the fee; lower paid places are partial rebates. Read the live `prize_brackets`.

### The behaviour you want, by priority
1. Move at full speed (maximum 5 units/s in replays). Standing still scores nothing.
2. Turn to the nearest reachable green candy.
3. Prefer clusters: two greens in a line beat one slightly closer.
4. Steer around red when it is on your path (about 1 unit of clearance). One red cancels one green.
5. Nothing green visible: drive straight, turning before walls (channel 2).
6. Do not chase a candy that another agent will clearly reach first.

### The observation and its layout
Five channels, 1 unit per cell, centred on you: 0 green, 1 other agents, 2 walls, 3 red, 4 empty. You see about 20 units each way.

The official text says "up" is your heading but does not say which tensor axis that is. Probing this base model suggests: **the last axis is back-to-front (high index = ahead), the third axis is lateral**, and positive rotate turns toward its high index; positive action 0 is forward. This is an inference. Signal's base model behaves differently, so do not share a layout between games. Confirm on your first replay.

### How to train
1. **Load, never rebuild the file.** Copy the ONNX weights into a matching PyTorch module, train, write the values back into the original graph (code in the advanced section).
2. **Write a simple teacher.** From channel 0, pick the target with the best `value = 1/(distance+1)`, penalised if channel 3 lies along the line; output turn proportional to its bearing, forward = cos(bearing), strafe to correct small offsets.
3. **Behaviour cloning.** Generate varied observations (0 to 20 greens, reds, agents, walls) labelled by the teacher.
4. **Improve with reinforcement learning (PPO)** in a small 2D simulator: +1 per green, -1 per red. Train with the penalty even at zero score, although the real game never goes below 0.
5. **Kill the noise.** The base output is sampled: Gaussian noise with a standard deviation of about 0.85 is added before the divide by 3. Lowering the `log_sigma` weight to about -4 makes the model act on its mean. It is a weights-only edit and usually the first thing to try.

### Simulator settings (from one public replay and the game page)
Square arena about -71 to 71, 250 agents, 70 s, 125 candies of radius 0.4 that respawn elsewhere when eaten, top speed 5, turning up to about 300 degrees/s. The red share is an admin setting; the guide and the game configuration disagree (20% and 30%), so randomise 0.2 to 0.4.

### Validate before upload
- Base and new file have identical nodes, initializer names, shapes and types.
- PyTorch and ONNX Runtime agree (remember the noise: compare with `log_sigma` very low).
- Hand tests: green ahead gives forward; green to each side turns toward it; red ahead does not.
- Simulator: mean score and rank against the unchanged base over at least 50 seeds. Upload only if clearly higher.

For scale: in one replay (11 December 2026) the winner scored 4 and about half the field scored 0. One match is not a benchmark.
