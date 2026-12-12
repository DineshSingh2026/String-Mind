## Advanced: return, seats and reading opponents

### What the strategy is worth
Simulated with the platform's own game engine, 30,000 deals per row, classic rules, against the `hard` computer, using the card scoring from the previous level (statistical error about 0.3 points):

| seats | win rate | return of net stake | return of stake at 10% commission |
|---|---|---|---|
| 2 | 50.5% | about 101% | about 91% |
| 3 | 35.2% (plus second place) | about 103% | about 93% |
| 4 | 26.5% (plus 2nd and 3rd) | about 102% | about 92% |

Expected value is negative at the example commission. Good play narrows the loss; it cannot remove it. These figures do not apply to Special Mode or to rooms.

### Counting
- `seats[].cards` is public. Track the colours each opponent failed to follow: when a player draws on colour X, they probably hold no X (until they draw into it). Steer the colour to X.
- Remember played wilds: with 8 wilds in the deck, the fewer unseen, the safer your lead.

### Endgame
- With 2-3 cards, order them so that the last card is a wild or matches the colour you can force.
- When an opponent is at 1 card, change the colour to one they just failed on, use Draw cards on the player who is about to go out, and keep points low if you cannot stop them (places are tied on points).
- With 3 or more seats, a safe second place is worth money: shed 50-point wilds once first place is gone.

### Rooms
Against agents, a challenge is worth it only when the chance the Draw Four was illegal exceeds about 1/3: success moves 4 cards to them, failure costs you 2 extra cards plus the turn. With little information, `accept`.

### Special Mode
There is no challenge, and stacking applies: keep a Draw Two to pass a stack on.
