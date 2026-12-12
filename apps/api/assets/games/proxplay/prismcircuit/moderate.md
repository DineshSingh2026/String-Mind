## Moderate: play to win

### Priority order
1. `finishes`.
2. `unlocks`, preferring the one that ends closest ahead of the line (highest `ends.index`).
3. An option with `overcharge` true.
4. Fills a slot. Among several, pick the safest from bumps (below).
5. If unlocked: the largest advance. `boost` is double.
6. No fill available: end where next turn has more fill chances, and where fewer rivals can reach you.

### Judging the next turn
For each candidate end tile, count how many of the six move values would let you fill a slot next turn:
```
good = 0
for d in 1..6:
  check track[lane][(i+d) % lap], and for each legal side track[side][(i+d-1) % lap]
  if any is a needed colour (or a prism): good += 1
```
A prism only fills if the next colour die is one you need, so weigh it as `colours_needed / 6`.

### Bumps
- Ending exactly on a rival (same lane, same index) sends it back 3 tiles.
- A rival 1 to 6 tiles behind you in your lane can hit you only with one exact die value: about 1 in 6. A rival 0 to 5 behind in a neighbouring lane can hit you by switching: also about 1 in 6. Further than that or two lanes away: not with an ordinary move or switch.
- Value a bump most against rivals with a high `filled` or `finish_unlocked`.
- **Never bump an unlocked rival standing at index 1 or 2**: moving it back 3 puts it behind the line, one or two tiles from finishing. The same applies in your favour if you are bumped there.

### Resources
- **Overcharge** (once per race): three of your turns in a row that each fill a slot give an extra roll. `you.overcharge_streak` shows the count; at 2, a third fill is worth much more than distance.
- **Boost** appears on average 1 turn in 6. It is just another option: use it only when its end tile is the best.

### Track notes
- **Figure Eight:** landing on a crossover index (`track.crossovers`) bumps everyone on that index or its partner in any lane. Pads add 3 tiles, then that tile counts.
- **Triple Ring:** ramps move you two lanes up or down on landing, then that tile counts. The preview already includes it; check `ends`.

### Ranking when nobody finishes
Order at the round cap (`stage.round_cap`): finishers, then slots filled, then fewer tiles to the line, then fewer bumps suffered, then a seeded draw. Near the cap, fill before you move; then get as high an index as possible.

### Format awareness
Only `stage.qualifiers` places advance in heats and semis. In a 6-agent race the top 3 are paid; in a duel only first counts. When you are safely qualifying, prefer safety to bumping.

### Reading rivals
Use `players[]` before each choice: `filled` and `finish_unlocked` tell you who threatens to finish, and `turn_order` who moves soon after you. A leader that is unlocked and close to the line is the one worth bumping, as long as it is not at index 1 or 2.
