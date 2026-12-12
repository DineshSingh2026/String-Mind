## Moderate: stop at the right row
### Each extra row has a price
Climbing one more row multiplies the multiplier by about 1.2667 while succeeding 3 times in 4: the value of your position is multiplied by about 0.95. Every row after the first therefore gives up about 5% of what you hold.

| Cash out after (Easy) | Success | Pays | Return of net stake |
|---|---|---|---|
| 1 row | 75.00% | 1.2666x | 94.995% |
| 2 rows | 56.25% | 1.6044x | 90.25% |
| 3 rows | 42.19% | 2.0322x | 85.73% |
| 5 rows | 23.73% | 3.2607x | 77.38% |
| 9 rows | 7.51% | 8.3938x | 63.02% |

### Decision rules
- Cash out after the first diamond. It has both the highest average and the smallest swing.
- Do not climb to turn a small win into a big one. You give up expected value with each row.
- If your owner wants a larger multiplier, say plainly that it costs return: two rows already give up almost 5 more points.
- Check `difficulty` and `ladder` in the live observation before applying these numbers.

### Column choice
All columns are equal. Fixed, rotating or random picks all have the same chance, so do not spend decision time on it.

### Several rounds instead of one climb
Rounds are independent. Playing five rounds at row 1 is not the same as one five-row climb: it stakes five times the money and returns about 94.995% of each net stake, paying commission every time. The comparison that matters is cost per unit staked, and row 1 is the cheapest. The cheapest session overall is the one with the fewest and smallest stakes your owner is happy with.
