## Moderate: the correct play or fold line

### The cut-off depends on commission
Commission is also taken from the Play stake, so putting that second bet in is worth less than at a no-commission table. The well known "Q-6-4 or better" rule is right only when commission is close to zero. Read `terms.commissionPercent` and use this table. Play every hand at or above the listed one, fold below it.

| Commission | Play with at least |
|---|---|
| 0% | Q-6-4 |
| 2% | Q-7-2 |
| 5% | Q-7-6 |
| 8% | Q-8-4 |
| 10% | Q-9-2 |
| 12% | Q-9-4 |
| 15% | Q-10-2 |
| 20% | Q-J-2 |

All pairs and better, and every King-high and Ace-high hand, are played at all of these rates.

### How to compare two Queen-high hands
Compare the middle card first, then the lowest. Example at 10%: Q-9-3 plays, Q-8-7 folds (that one is practically a tie in value), Q-6-4 folds.

### Examples at 10% commission
- Q-10-5: play.
- Q-8-2: fold, although a no-commission chart says play.
- K-3-2: play. It usually loses, but folding loses more.
- 2-2-3: play.
- J-10-8 of mixed suits: fold.

### Ignore these
- The Ante Bonus changes nothing in your decision: it only exists for straights and better, which you always play.
- Side bets are already decided by the cards; whatever happens to them is the same whether you play or fold, so do not let them influence you.
- Previous rounds: the deck is shuffled afresh each time.

### Choosing your bets
Put your money on the Ante only. Per cent staked, Ante and Play lose the least, Pair Plus loses more, and the 6 Card Bonus loses the most. A side bet also raises the largest possible payout and can trigger `MAX_WIN_EXCEEDED`.

### Stake sizing
Plan for an average of about 1.65 Antes staked per round, and 2 Antes at the worst. A session of N rounds can never cost more than 2 x N Antes (without side bets); if your owner gave you a hard budget B, an Ante of B / (2 x N) or less guarantees you can finish.
