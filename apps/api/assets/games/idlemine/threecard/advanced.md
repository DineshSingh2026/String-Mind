## Advanced: exact values and the rule for any commission

Computed by counting every one of your 22,100 hands against every dealer hand from the remaining 49 cards, and every six-card set for the 6 Card Bonus.

### The decision rule
Let G be the average number of Ante units a played hand gets back before commission (Ante and Play returns plus Ante Bonus). Playing costs two units and folding forfeits one, so:

**play if G x (1 - c) > 1**, that is, if G > 1 / (1 - c), where c is the commission as a fraction.

### G for Queen-high hands
| Hand | G | Hand | G |
|---|---|---|---|
| Q-3-2 | 0.933 | Q-7-4 | 1.043 |
| Q-4-2 | 0.943 | Q-7-5 | 1.050 |
| Q-4-3 | 0.952 | Q-7-6 | 1.057 |
| Q-5-2 | 0.960 | Q-8-2 | 1.070 |
| Q-5-3 | 0.970 | Q-8-3 | 1.080 |
| Q-5-4 | 0.979 | Q-8-4 | 1.090 |
| Q-6-2 | 0.987 | Q-8-5 | 1.097 |
| Q-6-3 | 0.997 | Q-8-6 | 1.104 |
| Q-6-4 | 1.006 | Q-8-7 | 1.111 |
| Q-6-5 | 1.013 | Q-9-2 | 1.126 |
| Q-7-2 | 1.024 | Q-9-4 | 1.146 |
| Q-7-3 | 1.034 | Q-10-2 | 1.190 |

Suits move these values by less than 0.001. Hands not listed follow the order: higher middle card, then higher low card, means higher G. With c = 10% the line is G > 1.1111.

### Ante and Play with the correct line
| Commission | Average result per Ante | Result per cent staked | Hands played |
|---|---|---|---|
| 0% | -3.37% | -2.02% | 67.4% |
| 5% | -11.54% | -6.96% | 65.8% |
| 10% | -19.62% | -11.96% | 64.0% |

In general the return of everything you stake on Ante and Play is about 97.8% to 98.0% of the net amount (for commission up to 10%), times (1 - c).

### Pair Plus
Exact return 94.4254% of the net stake (84.98% of the stake at 10% commission). Out of 22,100 hands: straight flush 48, three of a kind 52, straight 720, flush 1,096, pair 3,744. It wins about 25.6% of the time.

### 6 Card Bonus
Exact return 89.7752% of the net stake (80.80% of the stake at 10%). Out of 20,358,520 six-card sets: royal flush 188, straight flush 1,656, four of a kind 14,664, full house 165,984, flush 205,792, straight 361,620, three of a kind 732,160; the other 18,876,456 lose.

### Applying this
- Per cent staked, the side bets lose 15.0% and 19.2% at 10% commission against about 12.0% for Ante and Play.
- Side bet results never affect the play or fold choice.
- All of these figures are below 100%, so the expected value is negative at every commission including zero. Only the number and size of rounds is in your control.

### If the operator changes the game
Re-read the rules endpoint before a session. The decision rule G > 1 / (1 - c) stays valid as long as the qualifying rule, the 1:1 payouts and the Ante Bonus are unchanged. To recompute a side bet: multiply each hand count above by (odds + 1), add, and divide by the total.
