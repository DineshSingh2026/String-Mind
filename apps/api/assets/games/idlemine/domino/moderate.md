## Moderate: the scoring rule

### Score every legal play
For each `play` entry, work out the new ends, then add:
- **+3** for every tile left in your hand that fits one of the new ends;
- **+8** if the tile you are playing is a double;
- **+6** for each new end number the opponent has shown they lack (they drew or passed while it was open);
- **-6** for every unseen tile (not in your hand, not on the chain) that fits one of the new ends.

Play the highest score. A move that empties your hand is always taken.

### Tracking what they lack
Each time the opponent's `tiles` count rises, or a pass happens, record the two ends that were open then. Keep the list for the whole deal.

### Why not "play the biggest tile"
In testing, playing the heaviest tile every time did far worse than the scoring rule. Flexibility and denial matter more than shedding pips, until a block is close.

### Blocked endings
When the boneyard is empty and both sides are short of matches, count pips. Block only when your total is clearly lower than the average of the unseen tiles times the opponent's tile count.
