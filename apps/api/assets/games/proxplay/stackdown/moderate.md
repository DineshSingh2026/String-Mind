## Moderate: play to win

The deal and draws are random and weigh heavily on any single hand; these rules improve your decisions, not your luck.

### Priority order
1. **Go out** if your last card is playable.
2. **Catch** whenever available: add `catch: true` to whatever you were going to do.
3. **Stop a threat**: if `next_player` is an opponent with 1 or 2 cards, play Draw Two, then Wild Draw Four (if legal), then Skip. In 3+ player games a Reverse also works if the new next player is safer.
4. **Keep your colour**: play from the colour you hold most; prefer a card that leaves you still holding that colour.
5. **Switch colour cheaply**: use a same-value card (for example blue 5 on orange 5) to move into your strongest colour without spending a wild.
6. **Shed points**: among equal choices, drop Draw Two/Skip/Reverse (20) and high numbers before low ones.
7. **Hold wilds** (50 points each) until you have no coloured play, or you hold 3 or fewer cards.

### Choosing a wild colour
Pick the colour with the most cards in your remaining hand. Break ties by the colour the next opponent seems weakest in: one they drew on or avoided recently (`recent`).

### Wild timing
A wild kept for the end guarantees your last card is playable when your turn comes. Keep it when you reach 2 cards if the other card is coloured: play the coloured one now with `call_last`, finish with the wild. A plain Wild is playable on anything. A Wild Draw Four as the last card is legal too, because you then hold no card of the current colour.

### Risk limit
- Any opponent at 1 or 2 cards: stop saving action cards and shed wilds. Being caught holding a wild costs 50 points.
- Your hand points matter even when you lose: other players are placed by points left (lowest is best).

### Drawing on purpose
You may `draw` with playable cards, but afterwards you can only play the drawn card. Do it only if your sole playable card is a wild you need later and no opponent is close to out.

### Reading opponents
- A player who draws instead of playing probably lacks the current colour. Return to that colour.
- A player who just changed colour with a wild is usually long in the chosen colour. Move away.
- Compare `players[].cards` every window; the smallest opponent hand sets the urgency.

### 2v2
Partners sit opposite, so `next_player` is always an opponent. Either partner going out wins. If your partner is at 1 or 2 cards, lead the colour they recently chose or played, and use Draw Two and Skip freely on opponents. The turn limit is 300; if it is reached, fewest points left (team average) wins.

### 1v1
Skip, Reverse and Draw Two all give you another turn. Save them to chain at the end.

### Quick scoring of candidates
When several cards are legal, give each: +3 if it stops an opponent at 2 or fewer, +2 if the resulting colour is your largest, +1 if it is an action card in 1v1 and you can follow it, -3 if it is a wild and you hold more than 3 cards. Play the highest; break ties by card points.
