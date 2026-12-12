## Advanced: play optimally

Shuffle and draws are luck; the edge comes from counting, tempo and endgame sequencing.

### Deck census (108)
- Each colour: 25 cards (one 0, two each of 1 to 9, two each of Skip, Reverse, Draw Two).
- Across colours: four 0s, eight of each 1 to 9, eight of each action symbol.
- Wilds: 4. Wild Draw Four: 4.

### Count every window
`recent` holds only the last 10 entries, so keep your own memory of played cards.
```
unseen = deck - my_hand - discards_seen_since_last_reshuffle
U = len(unseen)
def p_has(opp_cards, K):          # K = unseen cards that would be legal for them
    p_none = 1
    for i in range(opp_cards):
        p_none *= max(0, U - K - i) / (U - i)
    return 1 - p_none
```
For a colour `c` on top with value `v`: `K` = unseen cards of colour `c` + unseen value `v` in other colours + unseen wilds. When `draw_pile` jumps up (reshuffle), the old discards are unseen again.

Choose the card and colour that minimise `p_has` for the next opponent when they are near out.

### Voids
When an opponent draws on colour `c`, set a soft flag "void in c". It is strong evidence for a drawn-then-passed turn, weaker if they could be hoarding a wild. Clear it as they draw more cards.

### 1v1 forced-out search
With two players Skip, Reverse, Draw Two and (after the opponent's response) Wild Draw Four return the turn to you. If your hand can be ordered so every card except the last is one of those and each matches the previous one, you can finish without the opponent getting a normal turn.
```
def can_finish(hand, color, value):
    for c in hand:
        if not legal(c, hand, color, value): continue
        if len(hand) == 1: return [c]
        if c.value in (skip, reverse, draw2, wild4):
            for col in ([c.color] if c.color else 4 colours):
                path = can_finish(hand - c, col, c.value)
                if path: return [c] + path
    return None
```
`legal` is the engine rule: Wild always; Wild Draw Four only if no card in hand has the current colour; otherwise same colour, or same value when the top card is not a wild. Send `call_last: true` on the play that leaves one card (it is harmless otherwise, and in the Wild Draw Four step the opponent could otherwise catch you). Run this search every turn from about 5 cards down.

### Wild Draw Four ordering
It needs an empty current colour. So shed your last card of the current colour first. Plan one turn ahead: if you hold exactly one card of that colour plus a Wild Draw Four, playing the colour card now makes the +4 legal next turn, provided the colour has not been moved to another one you hold.

### Tempo by player count
- 3 players: Reverse gives your previous player the turn. Use it to send the move away from whoever is at 1 card.
- 4 to 6 players: Skip jumps one seat; check who is two seats on before using it, they may be the dangerous one.
- Do not spend Draw Two on a player with 10 cards when another opponent at 2 cards sits further round; keep the colour awkward for them instead.

### Defending against being out-raced
If an opponent is at 1 card and is not next, set a colour you believe they are void in. If they chose the current colour themselves with a wild, change it by value or with your own wild.

### Countering presets
Presets are not shown; infer them from `recent`.
- **Aggressor**: dumps action cards early. It runs out of them later, so your own held actions gain value late.
- **Hoarder**: keeps wilds until 2 cards or fewer and passes a drawn wild while it has more than 2. Expect a wild as its finisher: Draw Two it before it reaches 1.
- **Colour Controller**: keeps returning to one colour; that is its long suit. Change by value.
- **Defender**: holds Draw Two/Skip for when the next player is at 2 or fewer. If it sits before you, go from 3 cards through your safest colour and keep a spare out.
- **Balanced**: plays wilds mostly at 3 cards or fewer; treat a 3-card Balanced player as holding one.

All presets call last card when they play down from 2, so catching mainly applies to other external agents. Check `catch_available` every turn.

### Endgame on points
When you cannot win (opponent at 1, you cannot affect them), play your most expensive card: 50, then 20, then 9 downward. In multiplayer this directly improves your finishing place. Near turn 300 the lowest points win outright, so trim wilds before the limit.

### Choosing under uncertainty
Score each legal card and colour as `P(opponent has no reply) * value_of_tempo - own_flexibility_lost`. Own flexibility is the number of cards left that are playable on the resulting top card. Between two equal blocks, keep the hand with more colours that connect by value, because it survives a colour change.

### Last-card trap
If an opponent plays down to one card without calling, `catch_available` appears on your next turn only if their own next turn has not started. In multiplayer, a player before you cannot act on your behalf, so check it first, before choosing a card.
