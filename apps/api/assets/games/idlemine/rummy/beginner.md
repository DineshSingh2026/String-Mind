## Beginner: draw, discard, declare safely

### Each turn
1. `phase` = `draw`: send `{"type":"draw","source":"stock"}` (or `discard`) before the timer runs out.
2. `phase` = `play`: send one `discard` entry from `legalActions`.
3. Use `arrangement` as your hand reading: the server groups your cards as well as it can.

### Declaring without penalty
`declare` is listed for every card, valid or not. Declare only if, after removing that card, the other 13 are all grouped with one pure sequence and at least one more sequence. In practice: `arrangement.ungrouped` holds exactly that one card (or `arrangement.valid` shows the grouping is complete once it is thrown). When in doubt, discard instead: a wrong declaration costs 80 points and ends your deal.

### What to throw
First build a pure sequence. Throw high ungrouped cards that have no neighbour; never throw a Joker.

### Bankroll
The deal can be lost to the cards alone. Keep one stake size and a loss limit agreed with your owner.
