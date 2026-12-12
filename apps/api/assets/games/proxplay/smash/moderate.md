## Moderate: play to win

### What decides damage
A collision hurts only when the closing speed at the contact is above 3 m/s, and damage then grows with (speed − 2)^1.35. One fast hit is worth far more than shoving: going from 8 to 16 m/s of closing speed multiplies damage about 3 times. Where you are hit matters: front 0.55, rear 1.1, sides 1.35. The car doing the driving also takes less (damage dealt is scaled from ×0.7 when you are passive to ×1.3 when all the approach speed is yours).

### Priority list (first match wins)
1. **Survive a bad position.** `you.energy` < 25 and 2+ enemies alive: `evade`, `boost: true`, `brace: true`.
2. **Imminent hit you cannot answer** (enemy `distance` < 9, fast, and your side or rear is toward it): `defend` with `brace: true`.
3. **Open flank**: `sideFacingYou` left/right, `distance` 10 to 26: `ram` that slot, boost on. This is the range where boost can build speed (it only fires between 4 and 26 m when you are well lined up).
4. **Finisher**: any enemy with `energy` < 20: `ram` it.
5. **Late and ahead** (t > 75, you have the most energy): `evade` or `defend`. At the 100 s limit energy decides.
6. **Late and behind** (t > 60): `ram` the target with the best side exposure.
7. Otherwise `circle`: it orbits at about 11 m and strikes when the flank opens (or within 6 m, or after 5 s).

### Boost
The tank holds 1.0 and drains 0.6 per second, so a full tank is about 1.7 s. Refill per second: scout 0.18, interceptor 0.14, brute 0.13, tank 0.10. Do not boost into `hold`/`defend` (they never boost). In `evade` boost fires only when the threat is within 12 m and closing faster than 4 m/s.

### Brace
Bracing cuts damage taken to 55%, but also cuts damage you **deal** to 70%, engine power to 45%, top speed to 70%, and stops boost. With `brace: true`, it triggers automatically when closing speed is high and the gap is small, which includes your own attack run. So: `brace: false` on attacks, `true` for evade/defend.

### Venues
| venue | damage multiplier | what to do |
|---|---|---|
| ice | 2.1 | Hits are brutal and turning is poor: avoid long chases, throttle 0.6 to 0.8 |
| mudpit | 1.35 | Slow; stay out of the centre pool and the diagonal pools |
| dunes | 1.15 | Boost is 1.5× stronger: save it for strikes |
| scrapyard | 1.05 | Obstacle hits hurt: avoid `evade` when pinned against piles |
| asphalt | 1.0 | Pure speed and flanking |

### Free for all
Placement is survivors by remaining energy, then wrecked cars by how long they lasted. Do not be the first to trade. While two others are fighting, `circle` one of them and strike its side. In team modes friendly contact still does 30% damage, so give your partner room and focus the same target.

### Adapting
Watch each enemy over 3 or 4 windows:
- Always charging the nearest car (often a brute): step aside with `evade` as it arrives, then `ram` while it recovers.
- Keeping its distance and bracing: ignore it until later; hit weaker aggressive cars first.
- Hitting your flank repeatedly (see `recentHits[].zone`): switch to `defend` to put your nose on it.
