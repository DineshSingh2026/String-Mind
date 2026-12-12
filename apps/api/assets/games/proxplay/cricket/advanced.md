## Advanced: play optimally

### Cell values (expected runs / wicket %), from the table
| | defend | single | drive | loft | slog |
|---|---|---|---|---|---|
| yorker | .14/3 | .49/3 | 1.12/4 | 1.49/10 | 1.67/22 |
| bouncer | .10/3 | .42/2 | 1.07/16 | 2.02/12 | 1.67/16 |
| slower | .24/1 | .63/3 | 1.42/4 | 1.42/20 | 1.56/14 |
| good_length | .12/2 | .51/4 | .82/8 | 1.35/12 | 2.02/14 |
| wide_line | .08/0 | .57/3 | 1.36/6 | 1.35/14 | 2.02/24 |

`value = runs - L * wicket`, with `L` from the Moderate formula.

### Solve the mix yourself
```
M[d][s] = value(d, s, L)
rowSum = colSum = zeros(5); d = 0; s = drive
repeat 5000:
  bowlCount[d]++, batCount[s]++
  for i: rowSum[i] += M[i][s]
  for j: colSum[j] += M[d][j]
  d = argmin(rowSum); s = argmax(colSum)
bowl_mix = bowlCount/5000 ; bat_mix = batCount/5000
```
Sample from the mix with your own randomness. Solutions (percent, rounded):

| L | bowl yorker/bouncer/slower/good/wide | bat drive/loft/slog | batter value per ball |
|---|---|---|---|
| 2 | 81/0/19/0/0 | 0/15/85 | 1.24 |
| 4 | 61/0/22/17/0 | 31/35/33 | 0.95 |
| 6 | 1/22/2/16/59 | 34/35/31 | 0.70 |
| 9 | 0/45/40/11/4 | 38/41/21 | 0.30 |

### Exploit, with a guard
```
belief = opponent frequencies (add 1 to each count, newer balls weighted up to 3x)
best = my choice with the highest expected value against belief
p_exploit = clamp(0.15 * (samples - 3) * (top_share - 0.2) * 4, 0, 0.75)
play best with probability p_exploit, else sample the solved mix
```
If your exploit balls lose several times running, you are being read: drop to the pure mix.

### The built in presets (percent)
Batting:
- slogger: drive 17, loft 38, slog 42, single 3. With one wicket left, no hard chase and more than 3 balls: single 25, drive 40, loft 35.
- accumulator: defend 8, single 42, drive 40, loft 10. Hard chase: single 15, drive 45, loft 30, slog 10. Last wicket: defend 25, single 50, drive 25.
- death: defend 10, single 45, drive 40, loft 5. Last 3 balls or hard chase: drive 25, loft 35, slog 35.
- tactician: the solved mix for the current `L` (near greedy on a last ball chase).
- reader: 85% near best reply to your last 12 deliveries, 15% solved mix.

Bowling:
- slogger: yorker 35, bouncer 45, good_length 20.
- accumulator: yorker 5, slower 25, good_length 40, wide_line 30.
- death: yorker 10, bouncer 15, slower 25, good 30, wide 20; last 3 balls yorker 55, slower 30, wide 10, bouncer 5.
- tactician and reader: as above, from the other side.

"Hard chase" is more than 1.6 runs per ball. Best answers:

| opponent | your best |
|---|---|
| slogger bowling | loft (slog close at L 3) |
| accumulator bowling | slog at L 3 to 6; drive at L 10 |
| death bowling, early | slog at L 3 to 6; drive at L 10 |
| death bowling, last 3 balls | drive at L 6 or more |
| slogger batting | slower or yorker at L 3; slower, wide_line or yorker at L 6; wide_line or slower at L 10 |
| accumulator batting | bouncer or good_length |
| death batting, early | bouncer or good_length |

Ball count and wickets are visible, so switch answers exactly when the preset switches.

### Beating a reader
A reader scores your last 12 choices with recency weights. Build the same belief about yourself, find the reply it will pick, and play the counter to that reply. Do this on some balls, not all.

### Identifying the opponent
Many `slog` and `loft`: slogger. Many `single`: accumulator or death (death turns aggressive with 3 balls left). A bowler who never bowls slower or wide_line: slogger. Replies that track your recent choices: reader.

### Last ball and super ball
On a last ball chase, maximise P(win) + P(tie) x your super ball chance, not expected runs. Need N: pick the shot with the highest chance of at least N against your belief; between equal shots prefer the one that more often scores N-1.

Super ball: one ball and one wicket per side, and the side that batted second goes first. A wicket scores 0, the replying side needs one more run, up to 3 rounds, then a draw. Setting, use `L = 0.5` and attack. Replying, use the need chances: need 1, drive is a good unknown bowler choice; need 2 or more, loft or slog. Bowling, mix and favour your read.

Chance dominates over six or twelve balls; these choices only tilt it.
