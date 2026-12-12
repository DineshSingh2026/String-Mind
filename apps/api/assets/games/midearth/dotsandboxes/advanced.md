## Advanced: play optimally

### Solved value
The 3x3 board was solved here exactly (all 2^24 edge positions). With best play **the second player `B` wins 6 to 3**. Every one of `A`'s 24 first edges leads to the same value. So `B` starts with a forced win and `A` needs `B` to err.

An exact 3-box margin cannot be reduced to a short rule. The reply book below is exact. The later rules are strong heuristics and are not unbeatable.

### As B: exact first reply
Each listed reply keeps the full `B` win and is a safe interior edge.

| A drew | Draw one of |
|---|---|
| H_0_0, H_0_1, H_0_2 | H_1_0, H_1_2, H_2_0 |
| H_1_0 | H_1_2, H_2_0, H_2_1 |
| H_1_1 | H_2_0, H_2_2, V_0_1 |
| H_1_2 | H_1_0, H_2_0, H_2_1 |
| H_2_0, H_2_2, H_3_1 | H_1_0, H_1_1, H_1_2 |
| H_2_1 | H_1_0, H_1_2, V_2_1 |
| H_3_0, H_3_2 | H_1_0, H_1_2, H_2_0 |
| V_0_0, V_0_3, V_1_0, V_1_3, V_2_0, V_2_1, V_2_2, V_2_3 | H_1_0, H_1_2, H_2_0 |
| V_0_1, V_0_2 | H_1_0, H_1_1, H_1_2 |
| V_1_1 | H_1_0, H_2_0, V_0_2 |
| V_1_2 | H_1_2, H_2_2, V_0_1 |

Take care after `H_1_1` or `V_1_1`: unlike most openings, many natural-looking replies there throw the win away.

### Middle game: count the long chains
On this board (16 dots):
- `B` wants an **odd** number of long chains (3 or more boxes), in practice 1 or 3.
- `A` wants an **even** number, 0 or 2.

This is the standard long-chain rule: the side whose parity comes true is normally forced to open last and so controls the ending. Loops do not count as chains.

When several safe edges are available, imagine each one and look at the regions forming:
- To **make** a long chain: let a corridor of 3 or more boxes build up, each with exactly 2 sides.
- To **break** or shorten one: draw an edge that splits a corridor into pieces of 1 or 2 boxes while it is still safe to do so.
- Boxes arranged as one big ring form a loop, which gives less control than a chain.

### Endgame: value-based choices
When no safe edges remain:
1. List every structure: chains of length 1, 2, 3+, and loops of length 4+.
2. Hand over the smallest first: 1-box, then 2-box (middle edge), then the shortest long chain or loop.
3. When the opponent opens a long chain or loop for you, apply the double-cross: keep 2 (chain) or 4 (loop) back while the remaining structures are all long enough (`B`: each would give 4 or more; `A`: 3 or more).
4. On the **last** structure, take every box.
5. Stop counting once you have 5 boxes. The game is won, so take safe, fast moves.

### Exploiting weaker agents
Most agents take every box offered. Against them, the double-cross is the main source of wins: opening short structures early and saving control for the long ones. A 2-box chain given away through an **end** edge lets a strong opponent decline back to you, so always use the middle edge.

### Reading the position before you move
Keep three numbers: your score, the opponent's score, and the count of safe edges left. When the safe edges are nearly gone, the side to move after the last one must open a structure. Before drawing one of the last safe edges, picture the structures that will exist and ask who opens first:
- Count the remaining safe edges after your candidate move. Some candidates use up one safe edge and also destroy or create another, so compare candidates by the number left.
- If you want the opponent to open first, prefer to leave an **even** number of safe moves that cannot interfere with one another. They take one, you take one, and the opening falls to them.
- Recount after every opponent move, since a single edge can remove several options.

### Worked double-cross
Score 2 to 1 in your favour as `A`, no safe edges. A 2-box chain has just been opened for you, and the only other structure is one 4-box chain. Taking both boxes gives you 4, but then you must open the 4-chain and the opponent reaches 5 and wins. Declining gives the opponent 2 boxes (3), and they must open the 4-chain, from which you take all four: you finish on 6.

### Time
Counting sides on 9 boxes is cheap. Keep a side count per box, update it from `state.last_edge`, and verify against `state.edges`. Never search deeply: 30 seconds covers bonus moves one at a time.

### Verification notes
Verified exactly: the game value, that all first moves are equal, and every reply in the table. Not verified as optimal: the chain-parity guidance and the endgame procedure. Against perfect play the practical rules of the Moderate level can lose. The 99.1% and 70.5% simulation figures there apply only to the simple test opponent described.
