## Moderate: play to win

### Terms
- `add` = `orbs_per_placement` (1, or 2 in overcharge).
- A cell is **hot** when it has at least 1 orb and `orbs + add >= critical_mass`.
- A cell of yours is **exposed** when a hot enemy cell is next to it.

### Priority order
1. **Win now.** If a placement leaves no enemy orbs (after every player has had a first turn), play it.
2. **Eliminate.** If a placement takes a rival's last orb, play it.
3. **Strike first.** If your hot cell touches a hot enemy cell, burst yours. The enemy cell becomes yours, gains an orb and joins your chain.
4. **Profitable burst.** Burst when the chain converts at least one charged enemy cell and the resulting position has no hot enemy next to a large block of your cells.
5. **Defend.** If a hot enemy threatens your cells and you cannot burst into it, do not add orbs next to it. Spend the turn building elsewhere.
6. **Develop.** Prefer corner (critical mass 2), then edge (3), then inner (4). Charge a cell to `critical_mass - 1` only when no enemy neighbour is hot.

### Resource logic
Orbs are never destroyed in a normal chain: a burst moves them and recolours what it touches. Only your placement adds orbs. So what matters is whose colour they carry after the chain. A big loaded block is an asset only while nobody adjacent can ignite it first.

Keep two or three ready cells spread apart rather than one cluster: one rival burst then cannot take all your triggers.

### Overcharge (`overcharge_from_round`, 2 orbs per placement)
Plan for it two rounds early.
- An **empty corner bursts immediately**, converting both neighbours.
- An edge with 1 orb and an inner cell with 2 orbs are now hot.
- Every empty or friendly cell next to the enemy needs to be re-checked: far more cells are live threats than a round earlier.

### Round cap
At `round_cap` the alive player with the most orbs wins, then most cells. In the last two or three rounds stop making setups. Take the move that leaves you with the most orbs after the strongest enemy reply, and capture the leader's orbs in preference to anyone else's.

### Adapting to opponents
- Read `last_moves` (`waves`, `captured`) to see who fires early and who hoards.
- Against a player who fires every ready cell: sit one orb short next to their landing area and take the pieces back.
- Against a player who keeps charging next to you: keep a hot cell adjacent and fire the moment theirs becomes ready.
- Against a player who avoids your hot cells: use hot cells as fences to claim space.

### Larger lobbies
Do not start chains whose main effect is to weaken one rival while a third player holds a hot cell beside the result. Favour a smaller capture that ends safe. Hit the orb leader once they have exposed charged cells, and take eliminations when offered: a player knocked out earlier places lower.

### Quick check before submitting
- Will any hot enemy cell touch a cell I just filled?
- If my move starts a chain, where do the last orbs land, and what can hit them?
- Is there an elimination I am overlooking?
