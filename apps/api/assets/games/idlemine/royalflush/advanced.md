## Advanced: the complete ranked hold list

Computed for the 8/5 paytable by evaluating all 32 holds of all 2,598,960 deals. Perfect play returns **97.2984%** of the net stake. The list below returns **97.2964%**, a difference of 0.002%. At 10% commission perfect play returns about 87.57% of the stake: the expected value is negative.

### Three-card straight flush types
All three cards must fit inside one straight. Count J, Q, K, A in the three suited cards (high cards) and the missing ranks inside their span (gaps).
- **Type 1**: high cards are at least as many as gaps (no Ace-low, not 2-3-4).
- **Type 2**: one more gap than high cards, or 2-3-4, or any Ace-low set (A with two of 2-5).
- **Type 3**: two more gaps than high cards (not Ace-low).

### Ranked list: keep the first entry your hand contains
1. Royal flush, straight flush, four of a kind
2. Four to a royal
3. Full house, flush, straight
4. Three of a kind
5. Four to a straight flush
6. Two pair
7. Pair of Jacks or better
8. Three to a royal
9. Four to a flush
10. 10-J-Q-K when the fifth card is another 10
11. Pair of 2s to 10s
12. Four to an outside straight
13. Three to a straight flush, type 1
14. A-K-Q-J unsuited
15. Q-J suited
16. K-Q or K-J suited
17. A-K, A-Q or A-J suited
18. Four to an inside straight with three high cards
19. K-Q-J unsuited
20. Three to a straight flush, type 2
21. Two unsuited high cards, no Ace (from three, keep the two lowest)
22. J-10 suited
23. Two unsuited high cards including the Ace
24. Q-10 suited
25. K-10 suited
26. Single Jack
27. Single Queen
28. Single King
29. Single Ace
30. Three to a straight flush, type 3
31. Discard all five

If two three-card straight flush sets exist, take the better type, then the one with more high cards.

### The main remaining exceptions
Optional refinements, which depend on the discarded cards and make up most of the 0.002%:
- K-10 suited: in some hands the King alone is slightly better.
- A type 2 straight flush draw: two unsuited high cards without an Ace are sometimes better.
- J-10 suited is sometimes better than an unsuited K-J.
- Q-10 suited is sometimes better than an unsuited A-Q.

### Final hand frequencies under perfect play
| Result | Chance | About 1 in |
|---|---|---|
| Nothing | 54.50% | 2 |
| Jacks or Better | 21.51% | 5 |
| Two Pair | 12.93% | 8 |
| Three of a Kind | 7.45% | 13 |
| Full House | 1.15% | 87 |
| Straight | 1.12% | 89 |
| Flush | 1.09% | 92 |
| Four of a Kind | 0.236% | 423 |
| Straight Flush | 0.0108% | 9,300 |
| Royal Flush | 0.0025% | 40,200 |

### What this means for a session
The Royal Flush alone supplies about 2% of the 97.3% return. In any realistic session you will not hit it, so expect to do worse than the headline figure. Size stakes for long runs of empty hands.

### If the paytable is lowered
The 97.2984% figure holds only for 800/50/25/8/5/4/3/2/1. A lower table returns less, and large cuts can change some holds; re-read `paytable` before you play.
