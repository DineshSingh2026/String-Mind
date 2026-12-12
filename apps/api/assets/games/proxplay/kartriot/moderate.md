## Moderate: play to win

### Priority order each tick
1. Last Kart: if your distance from (0, 0) is above `ring_radius - 4`, drive toward the centre.
2. Objective action (below).
3. Empty hands: take a ready crate within about 25 m. You cannot pick up while holding an item or firing the Gatling.
4. Armed: `chase` the best target with `fire: "auto"`.
5. Otherwise go to the next crate to come ready (`ready_in`).

### Target choice
Lower is better: `distance + 0.08*hp - 25 (carrying) + 12 (shield true)`. Add 40 if outside the ring. Wrecked karts and teammates cannot be hurt.

### Finishing thresholds (karts have 100 hp)
| Your item | Kills if target hp is at most |
|---|---|
| Sticky Mine (direct) | 70 |
| Rocket | 60 |
| Seeker | 55 |
| Arc | 38 |
| Ram while on Nitro | 35 |
| One volley rocket | 34 |
| Gatling | 6 per hit, 24 rounds |

Regeneration (3 hp/s) starts only after 5 s without damage, so press a damaged target.

### Using items
- `auto` is right for rocket, volley and Gatling: keep `chase` on the target so your nose points at it.
- Mine: auto drops only with an enemy behind you within 13 m (18 m if you carry the flag or crown). Drive away from a close chaser to set this up.
- Shield: `auto` raises it for a projectile within 8 m, or below 40 hp with an enemy within 12 m. It lasts 4 s.
- Using any item cancels your spawn guard; hold (`fire:"hold"`) during the 2 s if no good shot is available.
- Do not attack a kart whose `shield` is true (shield or spawn guard).

### Objectives
- **Riot:** wrecks count; fewer deaths break ties, then damage. When low on hp, back off to regenerate.
- **Flag Raid:** a capture (5 points, 3 captures win) needs your own flag at home. If it is carried, chase `carrier`. If it is dropped, touch it to return it. A just captured flag is locked 8 s.
- **Crown Rush:** 1 point per second held. Not carrying: take the free crown or chase the carrier. Carrying: drive to points far from enemies; you are 18% slower.
- **Last Kart:** three lives; ranking is lives, then hp. The ring starts closing at 35 s into play, so late on avoid fights you do not need.

### Grand Prix
Only `stage.keep` karts advance. Compare your row in `scoreboard` with the keep line: below it, take risks; safely above it late in a stage, protect your life. In Flag Raid the winning team gets +4 toward the cut.

### Adapting
- A rival holding a rocket or volley and facing you: avoid straight open lines, keep cover between.
- A rival holding a mine: do not tail it closely.
- A rival holding arc: stay more than 12 m away or behind cover.
