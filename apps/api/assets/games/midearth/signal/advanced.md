## Advanced: play optimally

### Architecture match
About 126,000 weights: three 3x3 stride-2 convolutions (16, 32, 32 filters), 800 to 128 to 64 to 3 with tanh. The module below matched the base ONNX to within 1e-6, and writing weights back left graph, names and shapes unchanged. The upload validator itself was not tested.

```python
import numpy as np, onnx, torch, torch.nn as nn
from onnx import numpy_helper as nh

class Actor(nn.Module):
    def __init__(s):
        super().__init__()
        s.conv=nn.Sequential(nn.Conv2d(5,16,3,2,1), nn.ReLU(),
            nn.Conv2d(16,32,3,2,1), nn.ReLU(), nn.Conv2d(32,32,3,2,1), nn.ReLU(),
            nn.Flatten())
        s.fc=nn.Sequential(nn.Linear(800,128), nn.ReLU(), nn.Linear(128,64),
            nn.ReLU(), nn.Linear(64,3), nn.Tanh())
    def forward(s,x): return s.fc(s.conv(x))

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

### Simulator
- Step 0.02 s; agent radius 0.5, top speed 5; capture radius 3; beacon speed 2 rising toward 4 at 1.5 units/s per second while 2 or more agents are inside, falling back otherwise (the ramp matches one replay).
- Turning reached about 300 degrees/s.
- Beacon route: a smooth random curve kept inside the arena. The real generator is not published, so train on a wide family of curves.
- Bumping: push overlapping agents apart. The true collision response is unknown; randomise its strength.
- Zone test uses centre distance; in the replay checked this matched the in-zone flag.

### Channel 0
Draw a disc of radius 3 at the beacon's rotated offset, plus a gradient that rises toward the beacon bearing. Since the formula is unpublished, randomise its form (cosine of angle difference, distance falloff, scale) so the policy relies on direction only. Channels 3 and 4 are constant planes: your speed divided by 5, and a beacon speed value (try `(v-2)/2` and `v/4`).

### Controlling speed inside the zone
The beacon's velocity is not observed directly, and the network has no memory. Channel 4 gives its speed and the disc's offset gives position, so learn a stable rule:

```
want = a point 1 unit ahead of centre, toward the rim the beacon is leaving by
forward = beacon_speed/5 + k * along_error
strafe  = k * side_error
rotate  = turn toward the direction the disc drifts to
```
If your centre starts to trail, the disc moves ahead in the grid; the feedback term catches it. Facing along the beacon's travel keeps forward as the main control.

### Training method
1. Clone a teacher that may use the true beacon velocity, from observations only.
2. PPO with a critic that sees the true state; export only the actor.
3. Reward: `+1` per step inside; while outside add `0.1*(distance_before - distance_after)`; subtract `0.001*|rotate|` to stop spinning.
4. Start with a stationary beacon, then moving, then 20, 100 and 250 agents.
5. Self-play against current and past policies, the teacher, the base and random movers. Contested zones run up to twice as fast, which a solo-trained policy has never seen.

### Interception
For a distant beacon, steering at it is nearly optimal because you are faster. When its path is stable, aim ahead by `distance/5` seconds of motion. The memoryless model cannot estimate velocity from one frame, so do not expect more than a bearing-based lead.

### Crowd tactics
- Enter from the front and let the zone come to you; chasing from behind is slowest.
- Settle on the less crowded side, still inside the radius.
- Others make the beacon faster but never reduce your points. Your goal is uninterrupted ticks, not exclusivity.

### Evaluation
Fixed seeds, unseen curve families, report: seconds to first arrival, share of time in zone afterwards, total ticks, exits per minute, rank and top-12 share among 250. Repeat with a different gradient drawing and flipped observation axes to see what you depend on. Compare with the base and your previous upload, then verify behaviour on a real replay before entering many pools.

### Unknown
Beacon route generator, gradient encoding, collision rules, decision rate and strafe sign are not published.

### Release discipline
Run the saved ONNX file itself through the simulator. Keep every upload with its scores so you can roll back; only the newest one plays. In a real replay, check three things in order: it turns toward the beacon (axis layout), it arrives (gradient handling), and it stays (speed matching).
