## Advanced: play optimally

### Why answer every row
The reflex misreads a row with probability `e + 0.035*clamp((v-7.5)/8, 0, 1)`, where `e` is 0.03 for the default `steady` preset (0.04 to 0.045 for others); 35% of that on rows involving gaps or crumbles, half on corners. Over dozens of rows this adds up. An accepted answer is never misread.

### Timing model
- A jump or slide fires 0.3 s before the row. Jump lasts 0.62 s, slide 0.75 s.
- A pending jump waits until you have landed; a slide waits until the jump has under 0.05 s left. A jump cancels a slide.
- An answer sent late still fires if it is applied before you reach the row, but plans apply only at ticks, up to 1 s later. Answer rows when they first appear.
- An answer's `lane` starts steering you when that row is within about `v*1.8+6` m. An answered row with no lane holds your current lane. Corner lanes are ignored except for `shortcut`.

### Free safety
`jump` is harmless on `open`, and clears `low` and `gap`. So when a lane might be a gap by the time you arrive (a crumble lane, or an icicle that will leave a pile), answer `jump`. Jumping over a crumble tile also does not use up one of its holds. Never jump into `high` or `block`.

### Hidden-state arithmetic from visible fields
```
for row in ahead:
  for L in lanes:
    cell = row.lanes[L]
    if row.topple and L == row.topple.lane: cell = row.topple.becomes
    if row.crumble and L == row.crumble.lane:
        before_me = count(nearby in lane L with 0 < ds < row.ds)
        if row.crumble.holds_left - before_me <= 0: cell = gap
    cost[L] = inf                      if cell == block
            = inf                      if |L - you.lane_pos|*lane_sec > row.eta
            = 0 if open, 1 if jump/slide, 2 if gap
            + 0.45*|L - you.lane| + 0.8 if a runner is 0..4 m ahead in L
  choose min cost; answer {id, lane, move}
```
Topples trigger when the front runner is 22 m (pillar) or 18 m (icicle) short of the row and land 0.9 s or 0.7 s later. Even the leader at normal speed arrives after the landing, so always plan on the fallen state.

`nearby` covers only the 8 closest runners within 16 m; for distant corners treat the plank count as uncertain.

### Plan across two rows
Check the next row before choosing: prefer the lane from which the following safe lane is one step, not two. On ice a two-lane move takes 1.0 s, which can exceed the gap between rows at high speed.

### Gusts (final)
At each onset, runners inside the zone are pushed one lane toward `pushes`, and the push holds for 0.7 s. Not affected: airborne or dashing runners, and anyone already in the edge lane on the push side. Use `blowing` false and `next_toggle_in` small to predict the onset; then either ride the push-side edge lane or be in a jump as it starts.

### Warden numbers
```
target_gap = 8 + (2.6 - 8)*clamp(t_stage/45, 0, 1)
warden_speed = v + clamp((gap_to_tail - target_gap)*0.9, 0, 4.5)   (+3 if tail is stumbling and gap < 7)
caught when gap <= 0.35
```
A stumble costs about `0.5*v` metres (4 to 8 m). After the first 45 s the tail cannot afford one without a shield. Not being the tail is your real margin: your lead over the last runner adds to the 2.6 m. After a catch the Warden slows to 55% for 1.4 s.

### Dash value
A dash gains about `0.8*v` metres (6 to 13 m) before blocking is counted. Best uses, in order: escaping the Warden; breaking a block just before the finish when you sit at `rank == quota+1`; passing a plank queue; passing the leader to leave its glare. Hold it if you are safely qualifying with no pressure, and fire before `finish`, since it is lost at the next stage.

### Stage and endgame
- 16 runners: quotas 8, 6, 4, then a final of 4. 8 runners: two early venues (6, then 4), then the final.
- Early stages: qualifying is all that counts, apart from coins for the next head start.
- Final: only finishing order matters among finishers; take planks with holds to spare and dash for position. If you are alone with a clear lead, drop all gambles. If nobody finishes, the last runner caught wins, so late in a wipe-out, survival beats speed.

### Opponent model (built-in presets)
| Preset | Planks taken when `holds_left` (after queue) | Falling hazards | Items |
|---|---|---|---|
| steady | never | respects | shield and magnet at once; dash when threatened, blocked, or near the end |
| collector | 3 or more | respects | same, follows coins |
| dasher | 2 or more | trusts unfallen ones | fires dash at once |
| gambler | 1 or more | trusts unfallen ones | keeps shield for danger |

Dashers and gamblers can run into pillar lanes and onto thin planks; leave them the front of the queue at a plank with one hold. Frames are cosmetic: all runners have the same physics.

Course layout, traffic and gusts vary, so careful play lowers risk but does not guarantee a result.
