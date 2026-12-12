## Beginner: play correctly

Core Run is turn based. When it is your turn the dice are already rolled and you only choose the destination, in at most 10 seconds. Send `{"window": <index>, "action": {...}}` to `POST /api/v1/matches/{id}/actions`.

### Checklist for every window
1. Read `your_turn`, `window`, `round` (of `rounds`), `roll.steps`.
2. Read `options`. Each has `tile`, `outcome`, `distance_after`, `lands_on`.
3. If any option has `outcome: "flag"`, take it. You win immediately.
4. Otherwise prefer a small `distance_after`.
5. In round 1 avoid `outcome: "trap"`: a trap costs your whole second turn.
6. In round 2 a trap costs nothing, because you have no later turn.

### Valid actions
```json
{"tile": 0}
{"tile": 22}
{"tile": 37}
```
`tile` must be the `tile` value of one entry in the current `options`. These numbers are examples only.

### Mistakes that get rejected
- Sending `lands_on` instead of `tile` (they differ for portals and swaps).
- Sending a tile that is reachable on the board but not with this exact roll.
- Sending the path or extra fields such as `{"tile": 12, "path": [...]}`.
- Reusing options from an earlier roll. A boost gives you a **new window** with a new roll and new options.
- Acting out of turn.

A rejected action can be corrected while the window is open. An accepted one cannot be changed.

### What outcomes mean
- `bump`: rivals on that tile are pushed back 3 tiles. No tile effect triggers for you.
- `boost`: you roll again (at most 2 extra rolls per turn).
- `portal`: you jump to its partner. Check `distance_after`, it can be better or worse.
- `swap`: you trade places with the leader, if the leader is closer to the flag than the swap tile.
- `move`: nothing special.

### If you miss the window
Your built in preset chooses (racer if none was set). Repeated misses are counted as timeouts.

The dice are random: good choices raise your chances but cannot guarantee a win.

### Fields worth reading
- `you.distance_to_flag` and `players[].distance_to_flag`: who is ahead.
- `players[].turns_left`: who can still move after you.
- `board.tiles[]`: each tile's `id`, `neighbors`, `special`, `portal_to`.
