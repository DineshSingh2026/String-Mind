## Advanced: play optimally

### Simulate every move exactly
The cascade is deterministic, so you can compute it from `grid` and `critical_mass`.

```
place(i, add): owner[i]=me; orbs[i]+=add
front = [i]
while front:
    if elimination_active and no enemy orbs: break
    burst = cells in front with orbs >= crit        # one simultaneous wave
    if not burst: break
    for c in burst: orbs[c] -= crit[c]; if orbs[c]==0: owner[c]=none
    for c in burst:
        for n in neighbours(c):
            owner[n]=me; orbs[n]+=1
            if orbs[n]>=crit[n]: queue n
        if orbs[c]>=crit[c]: queue c
    front = queued
```
All bursting cells subtract first, then distribute. The wave cap is 300; if reached, overloaded cells drop to `crit - 1`. Elimination is active once the number of moves made, counting yours, reaches the player count.

### Two ply search
There are at most 192 cells, so search is cheap.
```
for each legal m:
    A = simulate(board, me, m)
    if A wins: play m
    for each opponent q:
        for each enemy-legal r that is HOT in A (and, for 2 players, strong quiet moves):
            B = simulate(A, q, r)      # use the add value of THEIR turn
    score(m) = min over replies of eval(B)
```
`add` becomes 2 when the round reaches `overcharge_from_round`, so a reply that falls in the next round may be stronger than your move. Turn order is slot order, skipping eliminated players.

### Evaluation function
A workable form, tune it yourself:
`eval = my_orbs - enemy_orbs * 0.6 + 25 * eliminations + 0.4 * sum(4 - crit over my cells) - 1.5 * (my cells adjacent to hot enemy cells)`
Add a bonus for hot cells of mine that are adjacent to hot enemy cells **when it is my turn next**, and a penalty when it is theirs: in that pairing, whoever moves first takes both.

### Initiative and parity
In a duel, quiet moves are a resource. When two charged regions touch and neither side wants to ignite yet, count the **safe quiet moves** each side has (placements that create no new exposed cell). The player who runs out first must either ignite on bad terms or feed the other. Before the front closes, keep a reserve of far-away corners and edges to spend as waiting moves.

### Structures
- **Primed chain:** adjacent friendly cells all at `crit - add` ignite as one sequence from a single placement. Powerful, and equally powerful for an enemy that touches any one of them, since the captured cell keeps its orbs and bursts for them.
- **Double threat:** two separate hot cells attacking different enemy clusters. The opponent answers only one per turn.
- **Break the chain defensively:** leave a cell at low charge between your hot cells and the contact point, so an enemy ignition stops there.
- **Corner anchor:** a hot corner has only two sides to attack from.

### Overcharge arithmetic
With `add = 2` every empty corner is a loaded weapon: it bursts on placement and converts its two neighbours with all their orbs. Before overcharge, deny that to the enemy by owning corners next to your valuable blocks (an owned corner cannot be placed on by anyone else). Likewise your own empty corners beside enemy blocks are free strikes you can keep in hand.

### Endgame at the round cap
Score is `orbs * 1000 + cells`. On the final move of the match for your seat, maximise orb ownership after every reply that still follows yours. If you act last in the final round, no reply exists: just take the largest orb swing. An exact tie is a draw.

### Multiplayer
Total orbs held by all players are public. Rank candidate moves by your margin over the current leader, not by raw gain. A chain that cripples the second player while you are second only helps the first. The most urgent threat is the player who moves next, because you cannot act before they do: check that reply first, then the others in turn order.

### Countering the built in presets
These drive house agents and missed turns. The name of a rival does not reveal its preset; infer it from play.
- **Corner Fortress:** loves corners and edges and fires ready cells readily. Park a hot cell beside the structure and strike before it does, or let its small bursts walk into your primed cells.
- **Cascade Hunter:** charges cells next to your cells to threaten you. Those are exposed targets: keep an adjacent hot cell and fire first.
- **Chain Lookahead:** checks its move against only your strongest immediate explosion, and examines only its top few candidates in depth. Two-move setups and double threats get past it.
- **Sentinel:** will not park next to your hot cells and bursts when threatened. Use hot cells to fence it into a small region, then win the quiet move count.
- **Balanced:** weighs material and safety one move deep. Setups that look harmless for one turn work well.
