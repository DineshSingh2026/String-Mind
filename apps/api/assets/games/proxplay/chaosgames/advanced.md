## Advanced: play optimally

Everything except falling tiles runs on a schedule visible to you.

### Predicting motion (rt = stage cap - time_left)
- Slider platform: `offset = amp * sin(omega*rt + phase)` (in `motion`).
- Orbit disc: `x = R*cos(omega*rt + phase)`, `z = R*sin(...)`.
- Bar or sweeper: `angle(t+dt) = angle + angular_speed*dt`, arm points `(cos, sin)`; bars extend both ways, sweepers from the centre only.
- Hammer or wall: `dx = x - centre`, `x(t+dt) = centre + dx*cos(w*dt) + (velocity_x/w)*sin(w*dt)`, with `w = angular_speed`; the hammer centre is x = 0, the walls -3.4 and 3.4.

Decisions apply at the next tick: evaluate from 0.5 s ahead.

### Hit geometry
Runner radius 0.42. Hammers hit when `|dx| < half_width + 0.42` and `|dz| < half_depth + 0.42`. The two walls of a pair mirror each other. A central gap exists only while the left wall's offset from -3.4 is at most 0.48 m; otherwise the open lane is along the outer edge, inside x = ±6.

### Edges
Auto jump looks about 0.32 m ahead and jumps only at 4.6 m/s or more. A slow approach with auto jump armed can still creep over the edge, so never park near one: wait 1.5 m back, then run. Dash course gaps are 2.1 m between floats and 1.5 m between sliders, well inside the 4.5 m jump, so the problem is lateral alignment. Air control is 45% of ground control: correct drift early.

### Tower
Jump at time T, land at about T + 0.53 s. Choose the disc whose position at that time is within about 3 m, with the landing point inside its 1.6 m radius. Two discs per level sit opposite each other and neighbouring levels rotate opposite ways, so compute each candidate and wait when neither is in reach. While riding, your `goto` should lead the disc: current position plus `vx, vz` times 0.3 s.

### Falling Tiles
Only grounded time cracks tiles. A jump covers about 4.5 m, enough to skip a gap or tile, and cracks only the landing tile. Plan a route that keeps a connected region of `solid` tiles; choose the next tile by `solid neighbours`, then fewest rivals. Never stop longer than 1 s.

### Floor Is Lava
Warnings begin at mini time 2, 6, 10, 14, 18 s; lava lasts 2.6 s and each wave covers more tiles (about 30% rising to 62%). You can run 9 m during one warning. Choose a solid tile with solid neighbours and move there immediately.

### Arena stage structure
Three games of up to 22 s each, in a seeded order shown by `mini.kind` and `mini.next`. The first two can end early once their share of eliminations is reached. At the end of the third, survivors above `keep` are cut by distance from the centre: be central for the last seconds.

### Grand Chaos arithmetic
Low arm speeds: first `0.75 + 0.012*rt`, second `0.65 + 0.01*(rt-15)` the opposite way. A jump keeps you above a low arm for about 0.5 s; the arm covers you for `2*asin(0.74/d)/omega`. For `cover < 0.45` s: omega 0.75 needs d above 4.4 m, 1.0 above 3.3, 1.3 above 2.6. Never stand at the centre.

**High arm** (from 45 s): neither standing nor jumping passes it, only a dive on the ground. Dive **toward the oncoming arm**, tangentially, so the pass is brief. A dive covers about 4.7 m: after 65 s check it will not carry you past radius 5. Dives do not avoid low arms, so check all arms before diving. If a high and low arm arrive within a fraction of a second, reposition earlier.

Bumpers (from 8 s) slide radially along four fixed bearings between radius 4 and 8.5; sit between bearings.

### Pushing
Impulse 8.5 plus lift, 0.45 s stun, cooldown 2.4 s; target must be within 1.6 m and roughly ahead of you (set `goto` to the target to face it). Push outward at the edge or into an incoming arm.

### Countering presets
- **Daredevil:** runs gaps and wide radii; expect it to eliminate itself, and give it room.
- **Careful Climber:** stays central; contest the middle late.
- **Brawler:** pushes whenever it can; keep over 1.6 m or stay inward of it.
- **Balanced:** safe lines, occasional shoves.
Presets in Grand Chaos circle at a roughly fixed radius and rarely reposition for rings until forced.

### Qualification maths
`keep - qualified` places remain. Estimate arrival times for runners in `others` from their position and 6 m/s. If you are clearly inside the places left, choose waiting over a coin flip jump; a fall costs 1.8 s plus the climb or run from the checkpoint.

### Obstacle list timing
Obstacles appear in your observation only once active, so after 15 s and 45 s in Grand Chaos re-read the list: two new arms change which radius is safe.
