## Moderate: the high-frequency hold decisions

Commission scales every payout equally, so it does not change which cards to keep.

### Words used here
- **To a royal / flush / straight flush**: that many cards of the target hand, to be completed by the draw.
- **Outside straight**: four cards in sequence open at both ends (2-3-4-5 up to 10-J-Q-K).
- **Inside straight**: a straight missing one rank in the middle, or A-K-Q-J and A-2-3-4.
- **High card**: J, Q, K or A.

### Trade-offs people get wrong
- Four to a royal beats a made flush, straight or pair: break them. Keep a made straight flush.
- Three to a royal beats four to a flush and any low pair, but not a high pair.
- A high pair beats four to a flush; four to a flush beats a low pair.
- A low pair beats four to an outside straight and any collection of high cards. Single exception: with 10-10-J-Q-K keep 10-J-Q-K.
- Keep both pairs of two pair; keep three of a kind alone.
- From a full house keep all five.
- A-K-Q-J of mixed suits beats two suited high cards.
- Two suited high cards beat a four-card inside straight with three high cards (such as 9-J-Q-K).
- With K, Q, J of mixed suits keep all three. With other sets of three unsuited high cards keep the two lowest (from A-Q-J keep Q-J).
- Never keep a four-card inside straight that has fewer than three high cards.

### Two suited cards with a 10
J-10 suited, Q-10 suited and K-10 suited are sometimes kept, but their order against other high cards matters; the full ranked list in the advanced level places each one.

### Quick check before sending
Search in this order and stop at the first hit: made straight flush or four of a kind; four to a royal; full house, flush or straight; three of a kind; four to a straight flush; two pair; high pair; three to a royal; four to a flush; low pair; outside straight; then suited and unsuited high cards. Discard everything only when nothing is left. Convert the chosen cards back to their positions in `hand`.
