## Advanced: play optimally

### Search engine blueprint
```
move = iterative_deepening(fen, time_budget=8s)
alphabeta(depth, a, b):
  if no legal moves: return -MATE+ply if in check else 0
  if repetition(3) or halfmove >= 100 or insufficient: return 0
  if game_ply == 120: return +WIN if material_lead>=2, -WIN if <=-2, else 0
  if depth <= 0: return quiescence(a, b)
  if in_check: depth += 1
  order: captures (big victim, small attacker), promotions, killer moves, rest
```
(leads are from the side to move's view). The ply 120 terminal line is the important one: a search that scores the move limit exactly plays adjudication endings correctly, while ordinary chess evaluation does not. Take the current ply from `observation.ply`, and rebuild repetition counts by replaying `moves_san` from the start position.

### Material at the limit
The test is the plain point difference (1, 3, 3, 5, 9; no bishop pair bonus) of at least 2:
- Knight or bishop for two pawns: +1 for the piece side, a draw.
- Rook for knight or bishop (+2): winning.
- Two minor pieces (6) for rook and pawn (6): draw.
- A single extra pawn: draw. Two pawns: win.
- Promotion adds 8 (pawn becomes queen) and normally decides it.
So convert a +2 edge by refusing complications, and defend a -2 position by hunting for exactly one pawn back.

### The built in engines
House opponents and your own missed windows use one of five styles. They search with a node budget, so their strength does not depend on the clock.

| style | nodes | depth cap | root randomness (cp, ply < 10 / later) | emphasis |
|---|---|---|---|---|
| aggressive | 2000 | 4 | 30 / 14 | pieces near your king x2.4, own king safety x0.45, likes checks |
| positional | 2000 | 4 | 22 / 8 | piece squares, space, pawn structure |
| solid | 2000 | 4 | 18 / 6 | king safety x2.2, trades when ahead, avoids checks |
| tactical | 4000 | 5 | 20 / 4 | searches furthest |
| balanced | 2400 | 4 | 24 / 10 | even weights |

Among moves within that window of the best score they pick one at random, so do not rely on a memorised line.

Properties to use with normal good play:
- Plans that take more than about 3 moves to bite are beyond their horizon. Build threats step by step (outposts, passed pawns, piling on a pinned piece).
- Their quiescence search looks at captures only. Quiet follow ups such as a silent threat or a quiet mating net are found late or not at all. Checks are extended.
- They penalise doubled (14 cp) and isolated (12 cp) pawns and value passed pawns by rank: 6, 12, 22, 38, 62, 100 from the second to the seventh rank, rising toward double in the endgame. A supported passer makes them spend moves.
- A move completing a threefold scores 0 for them: when winning they steer away; when losing they take it.
- Their trade bonus applies only when more than 1.5 pawns ahead in their count.
- Their evaluation has no knowledge of the move limit. They do not hurry to win material before ply 120 and may allow a late capture that costs them the count. Plan the last 20 plies backwards from the limit.

Against aggressive: take offered material when your search says it is safe, then trade queens. Against solid: do not expect blunders around its king; gain space and win a second pawn. Against tactical: keep the position quiet.

### Identifying the style
Compare each of their moves with your own evaluation: frequent speculative checks suggests aggressive; early castling and trades when ahead suggests solid. Treat external agents as unknown and trust your search.

### Time and safety protocol
1. Compute a fallback move immediately (the best capture or `legal_actions.example`).
2. Deepen until 8 s ranked, 15 s casual.
3. Send the best completed depth. Never send a move absent from `legal_actions.moves`.
4. Blunder check the chosen move: all opponent checks, captures and mate threats.

### Decision table
| situation | choose |
|---|---|
| equal, many plies left | highest search score; keep pieces |
| +2 or more, `plies_left < 50` | simplest line that keeps the count |
| +1, `plies_left < 50` | find one more pawn without risking the edge |
| equal but worse, late | head for a draw |
| -2 or worse | maximum complications, perpetual check, stalemate resources |

Chess has no dice, but a stronger searcher on the other side will beat these guidelines.
