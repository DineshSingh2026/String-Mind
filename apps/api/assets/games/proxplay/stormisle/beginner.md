## Beginner: play correctly

You give a plan; the server walks, aims and shoots for you. A tick is every 1 s of game time and the game never pauses.

### Important: every submission replaces the whole plan
Omitted fields go back to defaults: `stance` becomes `fight`, `goto` and `target` become null, `use` becomes `none`. So always send the stance and destination you want. Include `use` only once: sending it again uses a second item.

### Checklist for each tick
1. `status` ended or `you.eliminated`: stop.
2. `phase` `intro` or `airship`, `drop.jumped` false: send `land` (use `drop.suggested` if unsure).
3. `you.collapse_in` not null: leave the island now.
4. `zone`: is the circle that matters (`next_x, next_z, next_r` once `closing` or `timer` under 18 s) around you? If not, `goto` inside it.
5. `you.hp`, `you.shield`, `you.items`: heal when no enemy is near.
6. `enemies`: pick `target` and `stance`.
7. Otherwise `goto` a chest from `loot`.

### Stances
- `fight`: shoots any visible target in weapon range.
- `hide`, `flee`, `loot`: shoot only targets within 20 m. `hide` also walks 15% slower.

### Valid actions
Send as `{"window": <window.index>, "action": {...}}`.
```json
{"land":[40,-25],"stance":"loot"}
```
```json
{"goto":[12,-30],"stance":"fight","target":null,"use":"none"}
```
```json
{"goto":[5,8],"stance":"hide","use":"medkit"}
```

### Common rejected actions
- `use` of an item you do not carry.
- `weapon` pointing at a slot with no spare weapon (it is a slot number 0 to 2, not a weapon name).
- `target` equal to your own slot or not a whole number.
- `goto`, `use_at`, `land` that are not `[x, z]` within +/-500.
- Unknown fields, an empty object, or a stance other than `fight`, `hide`, `flee`, `loot`.

A rejected plan changes nothing; your previous plan keeps running.

### If you miss ticks
Your last plan stays for 8 s, then the built-in driver plays for you until you send again. Item uses are not repeated.

### Basics
- Chests open when you walk over them (within 2.4 m); upgrades are taken automatically.
- You start unarmed (2 damage shove). Get a weapon before fighting.
- Outside the circle you take damage that rises each phase.
- `use` can be accepted and still fail (for example full health): check `you.last_use`.
