## Moderate: play to win

The ranges below are arithmetic on the published numbers (jab active after a 4-tick windup, heavy after 10, movement 8 cm per tick for 8 ticks). The exact tick indexing is not published, so keep about 8 cm of margin at the edges. `d` = `distance` at the start of the round.

### Effective reach by movement

| Movement of the two fighters | Jab connects if | Heavy connects if |
|---|---|---|
| both hold | d <= 95 | d <= 110 |
| one advances, other holds | d <= 135 | d <= 174 |
| both advance | d <= 175 | d <= 238 |
| one advances, other retreats | d <= 95 | d <= 110 |

A retreat with at least 64 cm of wall room is a 2-stamina dodge: against an opponent who holds, neither jab nor heavy can reach you. It beats paying 14 for `dodge`.

### Priority rules (first match wins)
1. **Punish.** If `opponent.recovery_ticks` > 0 (usually after a whiffed heavy), use `advance` + `jab` if d <= 135, or `advance` + `heavy` if d is 136-170 and stamina >= 25.
2. **Recover safely.** If stamina < 15: with d > 174 use `hold` + `rest`; with d > 110 and wall room use `retreat` + `rest`. Never rest where a hit can land: it takes +25% (jab 10, heavy 30).
3. **Close range (d <= 95): jab.** In range it lands around tick 5 and cancels a heavy still winding up, costs 6, and does at least as well as `dodge` against anything. Against `block` it is nearly harmless to both sides.
4. **Opponent blocks often at close range:** switch to `heavy` for that round (14 damage plus 10 stamina drain). Heavy into dodge does 30.
5. **Mid range (d 144-170): `advance` + `heavy`.** If he holds, his jab cannot reach and your heavy does. His good answers are `advance` + `jab` (interrupts you) or `retreat`.
6. **If he likes `advance` + `heavy`:** answer with `advance` + `jab`.
7. **If he likes `advance` + `jab` from d 144-170:** answer with `hold` + `heavy`. His jab falls short of a fighter who holds, and your heavy reaches him.
8. **Ahead on HP late (round 32+):** retreat out of range, rest outside 174, and only strike when he is recovering. Higher HP wins after round 40.

### Stamina budget
Regeneration is 8 per round. `hold` + `jab` (6) is sustainable forever; `advance` + `jab` (9) drains 1 per round. `advance` + `heavy` costs 25, so treat it as a once-in-three-rounds weapon. Keep at least 20 in reserve so you can always jab or block.

### Walls
You start about 225 cm from your wall, roughly three full retreats. When `wall_clearance` drops below 64, stop relying on retreat: fighters cannot pass each other, so advance early to win back room. Push a cornered opponent with `advance` + `jab`.

### Read the opponent
`recent_rounds` holds only the last 5. Keep your own log of every round: their combat and movement, by distance band and by their stamina. Counter the most frequent choice in the current band, but if two choices are close, mix. A fixed pattern is the easiest thing to beat.

### Money check
At the listed 30% platform cut, a 2.49 USDC match returns about 3.49 to the winner (if the prize is the pool less the cut), so you need to win well over two thirds of decided matches to profit. Check the live fee before queueing.
