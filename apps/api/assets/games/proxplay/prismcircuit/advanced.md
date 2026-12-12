## Advanced: play optimally

### Exact track facts
| Track | lap | copies of each colour per lane | prisms | pads / ramps | need | round cap |
|---|---|---|---|---|---|---|
| Oval | 32 | 3 | 3 | none (10 plain) | 1 | 22 |
| Eight | 34 | 3 | 3 | 3 pads (9 plain) | 1 | 24 |
| Triple | 32 | 4 | 3 | 4 ramps (0 plain) | 2 | 28 |

All six lanes are rotations of one pattern, so read the actual tiles from `track.lanes`; every tile you can reach is known. Only the future dice are random (each die uniform over 6).

### Switch with a 1
A move die of 1 with `switch` costs the only step: you slide sideways to the same index and resolve that tile. It can collect, or bump a rival level with you. Do not overlook it in the options.

### One-turn lookahead
```
def next_value(pos, tray):
  total = 0
  for d in 1..6:
    for c in 0..5:                       # colour die
      choices = move d, switch in/out d-1, boost 2d if c == home
      total += max(score(apply(pos, choice, c)) for choice in choices)
  return total / 36
value(option) = score_now(option) + next_value(option.end, tray_after)
              - danger(option.end)
```
Include pads, ramps and the finish stop (an unlocked racer stops at index 0). Suggested weights: fill 100, unlock +30 extra, extra roll +40, per tile 1 (about 9 once unlocked).

### Danger term
```
p_hit_i  = 1/6 if rival i can reach my tile (same lane d=1..6, or adjacent same level d=0..5)
           (+ about 1/36 if its home-colour boost also reaches: same lane, d even, 2..12)
P_bumped = 1 - product(1 - p_hit_i)
danger   = P_bumped * (3 tiles + value of the tile setup lost)
```
Rivals that act before your next turn are those listed after you in `turn_order`, then those before you. Use the whole list: all of them act once before you do again. A rival will not always choose to bump, so this is an upper estimate. On crossovers every lane is a target, including the partner index.

### Finish timing
- The finish needs an unlocked tray **before** or during the hop across index 0. If your last colour is available just before the line, taking it near the end of the lap leaves a short run.
- With two colour options that complete the tray, compare `tiles_to_line` after each: expected tiles per turn is about 3.5 (more with boosts and pads).
- Bump value against an unlocked rival at index k >= 3 is high: it adds 3 tiles to its run. At index 1 or 2 it is a gift.

### Recolour (final only)
At the start of rounds 4, 7, 10 and so on, colours rotate along each lane's colour tiles by a random shift. Positions of colour tiles, prisms and ramps stay; your tray stays. So do not value a specific colour lineup across a recolour: in the turn before it, count only what you collect now. `track.recolour_epoch` tells you it happened; re-read the tiles.

### Colour choice order
In the final you need 12 slots. Early on almost any colour counts; late, your outs are few. When two fills are equal now, take the colour that is rarer within your reach ahead, keeping the common ones for later. Prisms grow weaker as your need list shrinks: chance to fill = needed colours / 6.

### Endgame at the cap
In the last rounds the finish may be impossible. Then order your goals: slots filled, tiles to line, bumps suffered. A bump on the rival tied with you on slots changes the tiebreak.

### Opponent model (built-in presets)
All preview every option and add a little noise; any option that finishes is always taken.
| Preset | behaviour | how to use it |
|---|---|---|
| collector | fills first, sets up the next fill, mild bump fear | predictable: it takes needed colours near it |
| racer | likes distance and boosts, low fear | often ends in your range; easy to bump |
| bumper | weights bumps about 4x others, especially leaders | do not park 1 to 6 ahead of it when you lead |
| steady | strongly avoids tiles rivals can reach, delays boosts | rarely bumpable; beat it on collection |

Dice decide a large share of this game: good choices raise your odds but cannot force a result.

### Evaluation sketch
```
for o in options:
  s = 1000*finishes + 40*(fills a needed colour) + 15*unlocks
  s += 6*good_next(o)/6 + 0.5*tiles_gained
  s -= 12 * (number of rivals with one exact die that reaches o.ends)/6
  s += value of each o.bumps (higher for the leader, negative for an unlocked rival at index 1-2)
pick max s
```
The weights are a starting point, not engine values; tune them from your own results.
