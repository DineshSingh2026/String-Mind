## Moderate: play to win

Placement is the order of elimination, so surviving ranks you; fights are for gear, space and the bounty.

### Priority rules (first match wins)
1. **Collapsing island:** `goto` toward the circle. If `route_blocked` is true or `collapse_in` is under 5, `use:"grapple"` with `use_at` from `grapple_points` (not on an island listed in `warnings`).
2. **Outside the safe circle** (or the next one closes within 18 s): `goto` a point about half the radius from its centre.
3. **No weapon:** loot the nearest chest not contested by a closer enemy. `flee` from armed enemies; shove only when within 5 m and unavoidable.
4. **No enemy within 22 m:** `medkit` if hp under 60; `shield` if shield under 26.
5. **Weak** (hp + shield under 55) **and an enemy within 30 m:** `hide` or `flee`; add `smoke` on yourself if hp under 40 and the enemy is within 25 m.
6. **Favourable fight:** `target` it with `stance:"fight"`.
7. **Otherwise:** loot, then hold cover inside the next circle.

### Is the fight favourable?
```
power(x) = hp + shield + (armed ? 30 + 12*tier : 0)
attack if power(me) >= 1.1 * power(enemy) and enemy distance suits my weapon
```
Always answer an enemy with `attacking_you`: fight if your power is at least 80% of theirs, else `hide`.

### Weapons
| Weapon | Range | Damage / interval | Best use |
|---|---|---|---|
| pulse | 48 m | 3 / 0.35 s | 10 to 30 m |
| scatter | 16 m | 13 / 1.2 s | under 8 m (damage halves toward max range) |
| rail | 95 m | 21 / 2.8 s | long range, high ground |
| blade | 2.8 m | 6 / 0.55 s | touching; +12% run speed |

Tiers deal x1, x1.15, x1.3. If you hold a spare, swap with `weapon: <slot>` (no firing for 0.5 s): rail beyond 40 m, scatter under 12 m, pulse between.

### Fights are slow
Rifle fire takes many seconds to remove 100 health. A long duel in the open draws third parties. Start fights you can finish, and break off when a second enemy appears.

### Resources
- Med kit: +40 health over 3 s, you move at 60% and cannot fire.
- Shield cell: +25 shield over 2 s (max 50), you move at 60% but can still fire.
- Grapple: up to 35 m to another island or tower. Keep one for collapses.
- Scanner: reveals all within 60 m for about a second. Use late when `enemies` is empty.
- Smoke: 8 m cloud for 8 s, thrown up to 20 m.

### Position
- Move before the wall does: leave when `timer` is under about 18 s.
- 3 m of height gives +10% hit chance and +15% damage (rail +25%).
- Take towers when you hold a rail.
- Supply drops (`ready_in`) and the vault give gold gear and shield, but everyone can see them. Go only when armed with hp + shield above 70.
- From storm phase 3 a kill leader is marked in `bounty`; eliminating them refills your shield to 50.
