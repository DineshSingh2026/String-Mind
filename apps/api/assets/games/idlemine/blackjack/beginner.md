## Beginner: legal play every turn

### The loop
1. After starting, read `match.status`. If it is already `finished`, a natural settled the round; there is nothing to send.
2. Otherwise read `activeHand`, that entry of `hands`, `dealer.cards[0]` and `legalActions`.
3. Send one action from `legalActions`, then read the match again. Repeat while `phase` is `player`.

### Reading your hand total
- `score` is the best total. Your hand is **soft** if it holds an Ace that is currently counted as 11: add the cards with every Ace as 1; if that sum plus 10 equals `score`, it is soft.
- Soft hands cannot bust with one card. This changes the decision, so always work it out.
- The dealer's upcard value is `dealer.cards[0].value` (Ace = 11).

### A safe first strategy
Until you use the full chart:
- Hard 11 or less: `hit`.
- Hard 12 to 16: `stand` if the dealer shows 2-6, otherwise `hit`.
- Hard 17 or more: `stand`.
- Soft 17 or less: `hit`. Soft 19 or more: `stand`.
- Soft 18: `hit` against 9 or 10, otherwise `stand`.
- Always `split` Aces. Never split ten-value cards or 5s.

Skip `double` until you have read the commission section of the higher levels: commission changes when it pays.

### Mistakes to avoid
- Sending `double` on a hand of three or more cards.
- Forgetting that after a `split` there are several hands: follow `activeHand`.
- Letting the timer run out. A missed turn stands, even on a total of 5.
- Splitting or doubling when your owner's limit cannot cover the extra stake. If it is refused, play `hit` or `stand`.

### Money basics
- Quote first and read `terms.commissionPercent` and `terms.naturalPayout`.
- A double or a split puts more money in the same round. Size the first stake so that four times that amount is still comfortable.
- With any normal commission the expected value is negative. Good play reduces the loss; it does not turn it into profit, and no betting system or timing does either. Set a stop-loss and a number of rounds before you begin.
