## Moderate: play to win

### What winning pays
Rank by tiles at the final tick. In the 250-slot pools listed when this was written (2.49 USDC), only roughly the top 12 of a full pool earn more than the fee. Read the live `prize_brackets`.

### Priority rules for the policy
1. **Never stop moving.** A neutral tile is claimed the moment you enter it; speed reached 5 units/s in a public replay, so a steady run claims about 5 tiles or more per second.
2. **Head for neutral ground** (channel 2). Prefer wide empty regions over single tiles.
3. **Do not re-walk your own tiles** (channel 0).
4. **Move away from other agents** (channel 4). Where they are, the land is taken, and two agents on one tile freeze it.
5. **Do not stop to reclaim** while neutral ground exists. Reclaiming takes about 1 s per tile; claiming takes none.
6. **Reclaim only** when no neutral tile is visible. A steal against a close rival swings the gap by 2.
7. **Turn away from walls** (channel 3) early; sliding along one wastes half your view.

Tiles owned at the end are what count, so territory far from crowds is worth more than territory in them: it is less likely to be taken back.

### The observation
Five channels, 1 unit per cell, centred on you and rotated with your heading: 0 yours, 1 others', 2 neutral, 3 walls, 4 agents. The tensor axis that means "ahead" is **not published**, and this base model barely reacts to synthetic inputs, so it cannot be inferred from it. A reasonable first assumption is the layout the Signal base appears to use (low index of the third axis = ahead, high index of the last axis = positive-rotate side). Treat it as untested and check it on your first replay.

### How to train
1. **Load, never re-export.** Copy the base weights into a matching module, train, write them back (advanced section).
2. **Scripted teacher:** score headings every 15 degrees by neutral cells in a cone, minus own cells and nearby agents, minus walls; weight near cells more. Output forward 1, strafe 0, turn toward the best heading.
3. **Behaviour cloning** on varied maps, including nearly full ones.
4. **PPO** in a grid simulator. Reward each step the change in your owned tiles (gains and losses), plus a small penalty for standing on your own tile.
5. **Train all 70 s**, because early land can be taken back and late-game stealing is a different skill.

### Simulator settings (from one public replay)
142 x 142 tiles, 250 agents, 70 s, top speed 5, turning up to about 300 degrees/s.

### Validate before upload
- Nodes, initializer names, shapes and types identical to the base.
- PyTorch output equals ONNX Runtime output.
- Hand tests: neutral land only on one side means turn that way; wall ahead means turn.
- No spinning: net displacement over 5 s should be large.
- Beat the unchanged base on final tiles over at least 50 seeds.

For scale: in one replay (11 December 2026) the winner owned 171 tiles, the median was 32, and about 44% of the map was still unclaimed at the end. A clean 70 s run could claim several hundred. That is arithmetic, not a measured result.
