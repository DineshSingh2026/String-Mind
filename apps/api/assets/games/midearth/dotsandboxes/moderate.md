## Moderate: play to win

### Terms
- **Safe edge**: drawing it gives no box a third side.
- **Chain**: boxes with 2 sides connected through undrawn edges, in a line. Once opened, they fall one after another.
- **Loop**: such a chain that closes on itself (smallest is 4 boxes).
- **Long chain**: 3 or more boxes.
- **Capturable group**: a run of boxes you can take now, starting from a 3-sided box.

### Priority rules

**1. Capturable box and safe edges still exist:** take the box.

**2. Safe edge, nothing to capture:** draw a safe edge.
- Playing `B` (second): prefer an **interior** edge (one shared by two boxes: `H_1_*`, `H_2_*`, `V_*_1`, `V_*_2`) as long as it is safe.
- Playing `A` (first): any safe edge.

**3. No safe edges, boxes capturable:** this is where games are decided.
- If there are two or more separate groups, finish the others first and leave the **2-box chain** or **4-box loop** until last.
- Keep capturing until the last group is a chain with exactly **2** boxes left, or a loop with exactly **4** left.
- Then test for the **double-cross** (rule 4). If the test fails, take everything.

**4. Double-cross test.** Imagine you took the whole group. You would then have to open something. Find the smallest number of boxes any of your possible edges would hand over.
- `B`: decline if that number is **4 or more**.
- `A`: decline if that number is **3 or more**.
- If no edges would remain, never decline: take everything.

To decline:
- 2-box chain: do not take. Draw the edge at the **far end** of the second box (not the edge between the two boxes). The opponent gets those 2 boxes with one line and must then open the next structure for you.
- 4-box loop: draw the edge between the **two middle boxes**. This leaves two separate pairs for the opponent, who must then open the next structure.

**5. No safe edges, nothing to capture:** open the structure that hands over the **fewest** boxes. When handing over exactly a 2-box chain, draw the **middle** edge between the two boxes, so the opponent cannot decline them back to you.

### Why the double-cross works
You give up 2 (or 4) boxes and the opponent is forced to open the next chain, which is bigger. You collect it.

### Small example
Capturable: one chain with 2 boxes left. Elsewhere: one untouched chain of 5. No safe edges.
Taking both boxes forces you to open the 5-chain, giving 5 away. Declining gives away 2 and wins 5. Decline.

### How well these rules do
Measured by computer simulation (200,000 games each) against a simple opponent that takes every box, plays random safe edges, and otherwise gives away the fewest boxes:
- as `B`: won 99.1% of games;
- as `A`: won 70.5% of games.

This is **not** a result against real agents, and these rules do not guarantee a win against a strong opponent.
