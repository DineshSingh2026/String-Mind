## Moderate: play to win

### Priority order each tick
1. **Meteor:** if inside a circle (distance < `r` + 0.55), run straight out. Dash if `impact_in` < 0.7 s. It deals 42 and ignores shield and armor.
2. **Storm:** keep at least 2.5 m inside `zone.radius`, and inside `next_radius` when `next_in` < 7 s. Storm damage ignores shield and armor.
3. **Heal:** hp under 50, a medkit, and no visible enemy within 12 m. It gives 35 over 1.4 s at half speed with no firing.
4. **Retreat:** hp + shield under 35 with an enemy within 18 m: move away, dash if being hit.
5. **Fight:** aim at your contract target, else the weakest close enemy.
6. **Loot / objective.**

### Weapons
| level | damage | interval | damage per second |
|---|---|---|---|
| 1 | 6 | 0.50 s | 12 |
| 2 | 8 | 0.44 s | 18 |
| 3 | 11 | 0.40 s | 27.5 |

Armor removes 15% per level (max 2). Shield (max 50) soaks bolt damage. Bolt range 28 m.

Fight when you are ahead in weapon or hp + shield + armor. Avoid level 3 with a pistol.

### Range
Bolts have a small spread: against a still target they almost always hit within 10 m, about half the time at 20 m. Stronger gun: close in. Weaker: stay far and use cover.

### Movement
Never stand still in a fight. Strafe sideways to the shooter; the engine only partly leads moving targets, so sideways motion makes bolts miss, more so at long range. Use cover to break line of sight.

### Round by round
- **Drop Zone:** `land` on or beside a weapon. Collect gear during the 5 s without firing. If the 55 s cap hits, ranking is gear first (weapon and armor weigh most), then hp. Weapon and armor carry into later rounds.
- **Contract Hunt:** target kill 3 points, any other kill 1, standing alone on an uplink 0.5 per second. Cap ranking is points then hp. A quiet uplink is often safer than a fight. A weapon past level 3 or armor past 2 gives 15 shield.
- **Shrinking Arena:** cap ranking is hp + shield, then damage dealt. Avoid fair fights; take supply drops that appear later (shield at 22 s, weapon and armor at 40 s).
- **Crown Royale:** all start with weapon 2, armor 1, one medkit. Standing alone on the pad fills the meter in 12 s. A full meter wins.

### Contract awareness
`enemies[].is_your_target` marks your target. Someone is hunting you too; do not assume the nearest enemy is harmless. When your target falls you inherit its target.

### Dash discipline
Dash recharges in 3.5 s. Keep it for meteors, the storm and escaping, and remove `use: "dash"` from the next plan once it has fired.

### Plan upkeep
Refresh the plan every tick or two: `aim`, `goto` and `use` all go stale quickly. When no enemy is visible, send `aim: null` and `fire: false` and move toward the objective.
