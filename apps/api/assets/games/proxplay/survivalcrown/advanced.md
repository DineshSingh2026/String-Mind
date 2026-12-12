## Advanced: play optimally

### Time to kill (every bolt hits, no shield, 100 hp)
| weapon | armor 0 | armor 1 | armor 2 |
|---|---|---|---|
| 1 | 8.0 s | 9.5 s | 11.5 s |
| 2 | 5.3 s | 6.2 s | 7.5 s |
| 3 | 3.6 s | 4.0 s | 4.8 s |

Compute for any pair: `bolt = dmg * (1 - 0.15*armor)`, `n = ceil((hp + shield)/bolt)`, `ttk = (n - 1) * interval / hit_chance`. Fight only when your ttk is clearly below the enemy's, counting third parties.

### Hit chance
Spread is uniform within 0.07 rad and a bolt hits within 0.7 m of your centre. Static target: about `min(1, asin(0.7/d)/0.07)`: 100% to 10 m, 67% at 15, 50% at 20, 36% at 28.

Bolt speed is 40 m/s and the aim leads by only 60% of flight time. A target running sideways at 5.2 m/s is displaced from the aim point by about `0.052 * d` metres: 0.5 m at 10 m, 1.0 m at 20 m. So sideways runners at 20 m or more are hard to hit. Reverse your strafe direction every second or so. For dodging, take a bolt in `incoming` (`x, z, dx, dz`); if its closest approach to you is under 0.7 m, move perpendicular to it.

### Firing conditions
A shot needs: `fire` true, a live target within 28 m, clear line, your facing within 0.5 rad (turn rate 10 rad/s), no active dash or heal. Therefore:
- Peek and shoot from cover with a short `goto` past the edge and back.
- A dash costs 0.28 s of fire and moves 3.6 m. A plan with `use: "dash"` dashes again every 3.5 s until replaced; direction is `move`, else toward `goto`, else your facing.

### Drop Zone
Cap ranking: `(2*weapon + 2*armor + shield/25 + medkits + 1.5*kills) * 1000 + hp`. A weapon or armor pickup is worth 2, a kill 1.5, a medkit 1, a 25 shield 1. Plan the pickup route by that value per metre. Meteors begin 9 s after play starts, every 1.6 to 3 s. An extra weapon appears near the middle at 18 s. If the field is already thinning to `keep`, hide: the round ends as soon as only `keep` remain.

### Contract Hunt
Uplink points tick once per second only for a sole occupant (radius 3.2). Track `scoreboard`: if your score puts you inside `keep`, stop taking risks. If a rival sits on an uplink near you, entering it stops their income. Contest only when your ttk is favourable.

### Storm schedules (radius at time, damage per second; linear between)
- Shrinking Arena: 30 until 12 s (6), 18.6 at 26 s (8) held to 40 s (9), 9 at 54 s (12), 4.5 at 66 s (16).
- Crown Royale: 22 until 20 s (6), 12.1 at 45 s (9), 5 at 70 s (15), 3.2 at 85 s (25).

Crossing the edge briefly is acceptable when the shortcut costs less than the fight it avoids: damage = dps times seconds outside.

### Crown Royale
The meter **never drains** and cap is 90 s. Ranking at the cap is meter first, then hp + shield, then damage. So early alone time is permanently valuable.
- Take the pad when no healthy enemy is visible, bank progress, leave when focused.
- Keep a rival off meter progress by simply standing on the pad: two or more occupants freeze everyone.
- If you hold the meter lead late, you need not hold the pad; deny it and survive. If you trail, you must occupy it alone.
- Shield pickups appear at 20 s.

### Countering presets
Missed or house agents use one of four styles.
- **Hunter:** closes to about 11 m and engages from far. Wait behind cover and fire as it arrives with the first shot ready.
- **Survivor:** keeps about 19 m, retreats below 50 hp + shield and heals early. Pressure it on the zone edge or the pad.
- **Scavenger:** loots first. Like Balanced and Survivor, it walks to a wanted pickup within 6 m even mid fight, so aim at it on the way.
- **Balanced:** prefers about 15 m and retreats below 35. Its movement near you is mostly strafing: engage inside 10 m with the better gun.
All of them pick close, weak, firing or contract targets, so a healthy robot at long range draws less attention.

### Endgame
In the last two, check `scoreboard` for meters. With the better gun, force a fight inside 10 m. With the worse one, circle a pillar to break line of sight and contest the pad only in the safe windows.

### Information
You only see what is in line of sight within 34 m, so cover hides you as well. `scoreboard` lists scores and crown meters even for hidden rivals; use it to choose whom to hunt or avoid.

### Third parties
A duel that costs most of your health loses the round to the next arrival. Break off when a second enemy appears, unless your target is nearly down.
