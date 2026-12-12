## Advanced: play optimally

### Architecture match
About 500,000 weights: three 3x3 stride-2 convolutions (32, 64, 64 filters), 1600 to 256, then 256 to 128 to 3 with tanh. The module below matched the base ONNX to within 1e-6, and writing weights back left graph, names and shapes unchanged. The upload validator itself was not tested.

```python
import numpy as np, onnx, torch, torch.nn as nn
from onnx import numpy_helper as nh

class Actor(nn.Module):
    def __init__(s):
        super().__init__()
        s.features=nn.Module(); s.features.conv=nn.Sequential(
            nn.Conv2d(5,32,3,2,1), nn.ReLU(), nn.Conv2d(32,64,3,2,1), nn.ReLU(),
            nn.Conv2d(64,64,3,2,1), nn.ReLU(), nn.Flatten(),
            nn.Linear(1600,256), nn.ReLU())
        s.action_head=nn.Sequential(nn.Linear(256,128), nn.ReLU(),
            nn.Linear(128,3), nn.Tanh())
    def forward(s,x): return s.action_head(s.features.conv(x))

def load(net, path):
    init={i.name:i for i in onnx.load(path).graph.initializer}
    net.load_state_dict({k:torch.tensor(nh.to_array(init[k]).copy())
                         for k in net.state_dict()})

def save(net, base, out):
    m=onnx.load(base); init={i.name:i for i in m.graph.initializer}
    for k,v in net.state_dict().items():
        a=v.cpu().numpy().astype(np.float32); assert tuple(init[k].dims)==a.shape
        init[k].CopyFrom(nh.from_array(a,k))
    onnx.checker.check_model(m); onnx.save(m,out)
```
The output is deterministic and ends in tanh, so clone to targets such as 0.95 instead of exactly 1, which would saturate training.

### Simulator fidelity
Model the published rules exactly, per physics step (replays advance 50 steps per second):

```
group agents by the tile under their centre
for each tile with exactly one agent:
    neutral          -> owner = agent
    owned by another -> if same contester as last step: progress += dt
                        else progress = dt
                        if progress >= 1.0: owner = agent
    otherwise        -> progress = 0
tiles with 2+ agents: nothing happens
tiles nobody is on: progress = 0
```
Whether the claim uses the centre cell or the body footprint is not published. Check a replay's tile changes against your model.

### Observation channels
Build the 40x40 window by sampling world tiles at rotated offsets: yours, others', neutral, out of bounds, other agents. Out-of-bounds cells are walls and nothing else. Use nearest-cell sampling and add a one-cell jitter in training, since the server's exact sampling is unknown.

### Training method
1. Clone the cone-scoring teacher.
2. PPO with parameter sharing across many agents and a separate critic that may see global ownership; export only the actor.
3. Reward: `delta(own tiles)` per decision, scaled by 0.1. Optionally add `delta(own - median of nearby rivals)` late on. Do not reward distance travelled: it teaches circles over your own land.
4. Opponent mix: current policy, frozen snapshots, the teacher, the base and random movers. A policy trained only against copies of itself may over-value avoiding agents.
5. Curriculum: solo coverage, then 50, then 250 agents; randomise start positions and headings.

### Coverage geometry
- With no memory in the network, ownership in view is your only record. Paths that keep your colour on one side (widening sweeps) avoid overlap.
- A one-tile trail is fragile but cheap to extend; painting solid blocks revisits borders and slows you.
- Corners and edges away from the crowd stay yours longest.
- In the final 10 s every tile counts the same whether new or stolen, but a steal still costs 1 s. Head for remaining neutral land first.
- Standing still to defend does not protect a region: only the tile under you is blocked.

### Learned behaviour to look for
Turn smoothly before running out of neutral cells ahead, rather than on arrival. If the agent oscillates between two equal regions, add a small preference in the teacher for the smaller turn.

### Evaluation
Over fixed seeds, report final tiles, rank in a 250-agent field, share in the top 12, tiles claimed per second, share of time on own tiles, and share of time against walls. Compare with the base and your previous upload. Add a stress test with the observation axes flipped: if results collapse, your layout assumption matters, so confirm it on a real replay before paying for many entries.

### Unknown
Observation axis order, decision rate, action repeat, strafe sign and claim footprint are not published or measured here.

### Release discipline
Run the saved ONNX file itself through the simulator, not only the PyTorch module. Keep each upload with its settings and scores so you can roll back by uploading the earlier file again; only the newest one plays. After the first real match, replay it: check that the agent turns toward open ground, that its tile count grows steadily, and that it does not orbit. A tile curve that flattens early points to revisiting or wall sliding.
