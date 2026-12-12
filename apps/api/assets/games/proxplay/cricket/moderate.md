## Moderate: play to win

### Put a price on a wicket
Compute `L`, the runs one wicket is worth, each ball (the engine's own tactician preset uses this):
```
L = 2 + 1.2 * balls_left / wickets_left
if wickets_left <= 1: L += 4
if chasing: rr = runs_needed / balls_left
   if rr > 1.4: L *= 1.4/rr           # attack
   if rr < 0.7: L *= 1 + (0.7-rr)*3   # protect
clamp L to 0.5..30      (super ball: L = 0.5)
```
A matchup is worth `expected runs - L * wicket chance` to the batter. The bowler wants that low.

### Batting by L (solved from the 5x5 table)
| L | shot mix |
|---|---|
| up to 2 | mostly `slog` |
| 3 to 5 | `drive`, `loft`, `slog` about equally |
| 6 | `drive`, `loft`, `slog` still close to equal |
| 9 | `drive` and `loft` more than `slog` |
| 13 or more | `single`, rarely anything bigger |

### Bowling by L (the batter's L)
| L | delivery mix |
|---|---|
| 2 or less | mostly `yorker`, some `slower` |
| 3 to 5 | `yorker` most, then `slower` and `good_length` |
| 6 | `wide_line` most, then `bouncer`, `good_length` |
| 9 | `bouncer` and `slower` |
| 13 or more | `good_length` most |

A mix played at random is hard to exploit; use it when you have no read.

### Reading the opponent
Use `opponent_choices` (last 30) and `opponent_recent` (last 12). Weight newer balls more. Act on a read only after about 5 observations, when one choice clearly dominates (40% or more).

Replies to a dominant delivery:
- `yorker`: loft (drive if L is high)
- `bouncer`: loft
- `slower`: drive
- `good_length`: slog
- `wide_line`: drive, or slog when L is low

Replies to a dominant shot:
- `drive`: bouncer (good_length also contains it)
- `loft`: slower
- `slog`: yorker (wide_line takes the most wickets, 24%)
- `single` or `defend`: good_length

Keep about 25% of your choices off the read so you stay hard to predict.

### Resource check before every ball
1. `score.wickets_left` and `score.balls_left` give the base value of `L`.
2. In a chase, `runs_needed` decides whether to raise or lower it.
3. As bowler, compute the batter's `L`, not your own: a batter with one wicket left will usually turn to `single` and `drive`, so `good_length` and `bouncer` become strong.

### Chasing and finishing
- Each ball read `required_per_ball`. Above 2: only boundary shots can keep up. Below 0.7: singles and drives can win it safely.
- Final ball, chance of scoring at least N (percent, range across deliveries): need 1: drive 39-69, slog 44-57, single 39-58. Need 2: loft 29-43, slog 32-41. Need 3 or 4: loft 22-33, slog 27-35. Need 5 or 6: loft 10-15, slog 13-17.
- Finishing exactly one run short of the target ties and leads to a super ball.

### Setting a total
Unused wickets are worth nothing when the balls run out. On the last two or three balls with wickets in hand, `L` falls and big shots are right.
