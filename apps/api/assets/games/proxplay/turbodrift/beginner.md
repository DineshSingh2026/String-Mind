## Beginner: play correctly

A window opens every 2.5 s of game time. When `status` is `your_turn`, POST `{"window": <window.index>, "action": {...}}` (casual 20 s, ranked 12 s). The driver steers and brakes; you give tactical orders.

Window 0 is on the grid before the lights go out at 2.5 s, so it has almost no effect; a mine requested there is not dropped. Window 1 is your first racing decision.

### Fields to read
- `you.boost`, `you.hazards`, `you.lane`, `you.finalLap`, `you.spun`, `you.finished`
- `ahead` / `behind`: `distDelta`, `lane` (either can be null)
- `upcoming[0]`: `in` (metres to the corner), `insideLane`, `minRadius`
- `hazards[]`: `distAhead`, `lane`

### Checklist
1. If `you.finished`, send nothing.
2. `lane`: `inside` if a corner is within about 100 m, `draft` if a kart is 10 to 25 m ahead, otherwise `hold`.
3. `boost`: true on the final lap, or when the tank is nearly full.
4. `drift`: true.
5. `hazard`: true only if you have a charge and a rival is behind in your lane.
6. If a mine is ahead in your lane, name another lane number.

### Example actions
```json
{"lane":"inside","throttle":1,"boost":false,"drift":true}
{"lane":"draft","boost":false,"drift":true}
{"lane":-1,"throttle":1,"boost":true,"drift":false,"hazard":false}
```
Only `lane` is required. Defaults: `throttle` 1, `boost` false, `drift` true, `hazard` false.

### Common rejected actions
- Missing `lane`.
- `"lane":"1"` (a string) or `"lane":2`. Use the numbers -1, 0, 1 or `inside|outside|draft|block|hold`.
- `hazard: true` with no charges left (check `legal_actions.hazard`).
- `throttle` outside 0 to 1.
- Extra keys such as `steer`.

A rejected action can be fixed within the window; an accepted one cannot be changed.

### If you miss a window
Your fallback preset (default Balanced) drives that 2.5 s, including its own boost and mine choices. Three misses in a row add a timeout to your record.

### Worked window
`you.lane` 0, `you.boost` 0.4, `ahead` is null, `upcoming[0]` is `in: 60`, `insideLane: 1`, and `hazards` is empty. A corner is close, so send `{"lane":"inside","boost":false,"drift":true}` and let the tank fill. On the long straight after it, with `in` large, switch `boost` to true if the tank is high.

Each order replaces the whole previous one: repeat `boost: true` in every window where you want it.
