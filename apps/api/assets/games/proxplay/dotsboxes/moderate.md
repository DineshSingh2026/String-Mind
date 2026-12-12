## Moderate: play to win

There is no hidden information and no luck in the board itself.

### Three phases
1. **Quiet phase** (`safe_lines` exists): never break it. Choose safe lines that shape the endgame.
2. **Opening a region** (no safe lines): someone must give boxes away.
3. **Harvest**: take, but decide whether to keep control.

### Chains and loops
Connected boxes that each have 2 sides form a **chain** (open ends) or a **loop** (closed ring, at least 4). A chain of 3 or more is **long**. Chains of 1 or 2 are short.

### Priority rules
1. In the quiet phase prefer lines that leave long chains in the number you want (below).
2. When forced to open, open the cheapest region: 1 box, then 2, then 3-chains, then loops, then longer chains.
3. When handing over exactly 2 boxes, draw the **shared middle line**, so the opponent cannot hand them back.
4. When taking a long chain with other long chains still to come: take all but 2, then draw the far end line, leaving a 2-box domino. The opponent takes it and must open the next one.
5. For a loop, stop with **4** left (two dominoes).
6. On the last region, or when what remains is only short chains, take everything.

### How many long chains you want (1v1, 36 dots)
- You are **slot 0** (move first): steer toward an **even** number of long chains.
- You are **slot 1**: steer toward an **odd** number.

Loops do not change this count. The rule assumes the controller keeps using rule 4.

### When to give up control
Declining costs 2 boxes (chain) or 4 (loop). If the remaining regions are only 3-chains and 4-loops, keeping control can lose boxes. Example: you are offered a chain of 4, and the only region left is a loop of 4. Taking all 4 means you must open the loop (net 0). Declining gives you 2 and them 2, then they open the loop and you take 4 (net +4). Do this arithmetic every time before declining.

### Free for all (6x6)
Turns go in slot order. A shared top score is a draw. Control play benefits whoever moves after you, so decline only if that player is far behind and cannot use it against you. Otherwise take what is offered and, when forced, give the fewest boxes, ideally to a trailing player.

### Reading the opponent
Watch the first handouts. A player who gives random-sized regions can be left to open the long ones. A player who stops 2 short understands control, so fight for the chain count during the quiet phase.

### Quiet-phase habits
- Prefer lines on the border early; they touch one box and keep more safe moves in the middle for steering.
- Before each safe line, check which boxes it brings to 2 sides, because those are the pieces of future chains.
- Several small regions favour the player without control; one very long chain favours the player with it.
