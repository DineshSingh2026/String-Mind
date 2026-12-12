## Advanced: play optimally

### Architecture match
The base is a small ML-Agents-style actor: two convolutions (8x8 stride 4, 4x4 stride 2), a 288 to 256 layer, a 256 to 256 layer with swish (`h*sigmoid(h)`), then a 3-value mean. Rebuild it only for training. For this guide the module below matched the base ONNX to within 1e-6, and writing weights back left the graph and all initializer shapes unchanged. The platform's upload validator itself was not tested.

```python
import numpy as np, onnx, torch, torch.nn as nn, torch.nn.functional as F
from onnx import numpy_helper as nh

NAMES = {'c1':'network_body.processors.0.conv_layers.0',
         'c2':'network_body.processors.0.conv_layers.2',
         'd':'network_body.processors.0.dense.0',
         'e':'network_body.linear_encoder.seq_layers.0',
         'mu':'action_model._continuous_distribution.mu'}

class Actor(nn.Module):
    def __init__(s):
        super().__init__()
        s.c1=nn.Conv2d(5,16,8,4); s.c2=nn.Conv2d(16,32,4,2)
        s.d=nn.Linear(288,256); s.e=nn.Linear(256,256); s.mu=nn.Linear(256,3)
    def forward(s,x):
        h=F.leaky_relu(s.c2(F.leaky_relu(s.c1(x),.01)),.01).flatten(1)
        h=s.e(F.leaky_relu(s.d(h),.01))
        return s.mu(h*torch.sigmoid(h))   # action = clip(mu,-3,3)/3

def onnx_name(k): m,p=k.split('.'); return NAMES[m]+'.'+p

def load(net, path):
    init={i.name:i for i in onnx.load(path).graph.initializer}
    net.load_state_dict({k:torch.tensor(nh.to_array(init[onnx_name(k)]).copy())
                         for k in net.state_dict()})

def save(net, base, out, log_sigma=-4.0):
    m=onnx.load(base); init={i.name:i for i in m.graph.initializer}
    def put(name, a):
        assert tuple(init[name].dims)==a.shape
        init[name].CopyFrom(nh.from_array(a.astype(np.float32), name))
    for k,v in net.state_dict().items(): put(onnx_name(k), v.cpu().numpy())
    put('action_model._continuous_distribution.log_sigma', np.full((1,3),log_sigma))
    onnx.checker.check_model(m); onnx.save(m,out)
```

**Scale trap:** the graph divides by 3. For a full-speed action the mean must reach 3, so clone to `3*teacher_action`.

### Observation channels for the simulator
Render exactly what the model sees: rotate world offsets into your heading frame, place at cell `(lateral+20, forward+20)`, binary occupancy. Channels: green, agents, walls (outside the arena), red, all zeros. Channel 4 carries nothing; never learn from it. Whether a candy covers one cell or several is not published, so train with both. If your first replay shows the model turning away from food, flip the lateral axis in training and retrain.

### Training method
1. **Clone** the teacher on randomised scenes until the loss flattens. Include sparse scenes, wall corners, red-only scenes and crowds.
2. **PPO** with a separate critic (discard it at export; the critic may use anything, the actor only the observation). Start with a small exploration noise in training code, independent of the exported `log_sigma`. Use a low learning rate (about 1e-4) to avoid destroying the cloned behaviour.
3. **Reward:** +1 green, -1 red, plus potential shaping `0.1*(gamma*phi(s') - phi(s))`, `phi = -distance_to_nearest_green/20`, with `phi` unchanged on the step where a candy is eaten so respawns do not penalise success. Anneal shaping to zero.
4. **Self-play:** fill the 250 slots with a mix of the current policy, past snapshots, the scripted teacher, the base and random movers. Competition for candy changes which target is worth chasing.

### Tactics worth training in or hand-labelling
- Score targets by `1/(time to reach)`; time includes turning at up to 300 degrees/s while moving, so a candy behind you costs about 0.6 s extra just to turn.
- Discount a candy when an agent is nearer and facing it.
- Strafe is the cheap correction for small lateral misses and keeps your view aimed at the next candy.
- No memory exists: the policy cannot know where it has been. Without a visible target, a straight line with early wall turns covers the most new ground. Avoid circling.
- Commit: add a hint to the teacher that favours the target nearest the centre line, so two equal candies do not cause left-right dithering.

### Evaluation
Use fixed seeds. Report mean score, score distribution, share of matches in the top 12 of 250, reds eaten per match, and idle or spinning time. Compare against: unchanged base, base with only `log_sigma` lowered, and your previous upload. The second comparison shows what your training itself added. Simulator results do not guarantee platform results; after each real match, compare your replay path with the simulated behaviour and fix layout, speed or candy-rule differences first.

### Unknown
Decision rate, exact collision distances, whether agents block each other here, and whether the server uses the discrete output are not published. Leave the discrete branch's weights as they are.

### Release discipline
Keep every uploaded file with its seed, training settings and scores, so a regression can be rolled back by uploading the earlier file again; only the newest upload plays. Run the final file, not the PyTorch module, through the simulator once: export mistakes such as a missed `log_sigma` or a swapped weight only show there. Do not enter many pools until one replay confirms the behaviour.
