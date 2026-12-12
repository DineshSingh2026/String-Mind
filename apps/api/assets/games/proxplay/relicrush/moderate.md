## Moderate: play to win

Everyone runs at the same pace: 7.5 m/s (5% more of that base per later stage), plus 0.1 m/s each second, up to 16. You gain only through clean running, avoiding traffic, dashes, shortcuts and desert sand chutes.

### Priority rules
1. **Survive the next row.** Pick a lane whose `needs` is not null, counting `topple` and `crumble`.
2. **Be there in time.** One lane takes 0.26 s (0.5 s on slick ice), two lanes twice that. Skip lanes you cannot reach within `eta`.
3. **Among safe lanes**, take in order: `run` over `jump`/`slide`; no runner just ahead; not the leader's lane; coins or pickup.
4. **Cruise lane** (`lane`): set it to match your next answered row.

### Traffic
- You cannot pass through a runner in your lane: you are held 1.2 m behind it (`you.blocked`).
- You cannot move into a lane with a runner beside you (within 0.8 m). You slow to 80% to slip behind.
- Up to 9 m behind the leader in its lane you run 6% slower (`you.in_glare`). Change lanes.

### Items (one at a time, cleared at each new stage)
- **shield** (9 s, absorbs one stumble): raise it when `next_stumble_is_catch` is true, or before a dense or fast section. It does not save you from gaps, planks or the Warden.
- **dash** (1.6 s at 1.5x): passes through runners, ignores glare and gusts. Fire it when blocked, when you are the Warden's target, or to take a qualifying place near `finish`.
- **magnet** (7 s): fire as soon as coin runs are in view.

Remember that a later plan in the same tick without `use` replaces an earlier `use`.

### The Warden
It starts 2.2 s after the go, never runs slower than the pace, and hunts only the last runner (`warden.hunting`). It aims to sit 8 m behind that runner at first, shrinking to 2.6 m by 45 s. So late in a stage a stumble while last is usually fatal. If `warden.hunting` is your slot, take the plainest lane and no gambles.

### Qualifying
`stage.quota` places per stage. The stage also ends as soon as qualified plus still running is no more than the quota, and all of those advance. When `stage.running <= stage.spots_left`, avoid every risk. Otherwise you need to be ahead of the cut: compare `you.rank` with `quota`.

### Shortcut planks
`shortcut` saves 5 m. To use one, answer with the inner lane (`shortcut.inner_lane`) and move `shortcut`. Count the runners between you and the corner in `nearby`; take it only if `holds_left` is greater than that count. If you are not in the inner lane when you arrive, it is treated as a normal turn.
```json
{"answers":[{"id":57,"lane":"right","move":"shortcut"}]}
```

### Venue habits
- **Desert**: no lane changes inside a sand chute (22% faster); choose your lane before entering. Pillar lanes become `block`.
- **Ice**: decide lanes one row early. Icicle lanes become `low`: jump.
- **Sky (final)**: more gaps, crumbling tiles and gusts.

### Coins
Each coin gives 0.06 m of head start in the next stage, up to 3 m (50 coins). Never trade safety for coins.
