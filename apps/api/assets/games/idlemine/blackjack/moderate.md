## Moderate: the basic strategy chart

Computed for exactly these rules: one fresh 52-card deck per round, dealer stands on all 17s, dealer naturals settled before you act, double any two cards (also after split), re-splitting allowed. Dealer upcards are listed as 2-10 and A.

### Hard totals: hit or stand
| Your total | Hit against | Stand against |
|---|---|---|
| 11 or less | everything | none |
| 12 | 2, 3, 7-A | 4, 5, 6 |
| 13-16 | 7-A | 2-6 |
| 17 or more | none | everything |

### Soft totals: hit or stand
| Your total | Hit against | Stand against |
|---|---|---|
| soft 17 or less | everything | none |
| soft 18 | 9, 10 | 2-8, A |
| soft 19 or more | none | everything |

A pair of Aces that you do not split is soft 12: hit.

### Two refinements with three or more cards
When your hand already has three or more cards:
- hard 16 against 10: **stand** (the two-card hand hits);
- hard 12 against 3: **stand** (the two-card hand hits).

The small cards you have already used are no longer in the single deck, which tips both decisions.

### Why the usual internet chart is wrong here
Common charts assume no commission. Here commission is taken from **every** stake, including the extra one you add to double or split, while the extra hand only returns money through its own net stake. Each additional unit you wager therefore carries its own fee. Hit and stand decisions are unaffected; doubling and splitting become much less attractive as commission rises. Read `terms.commissionPercent` from your quote and use the matching row of the advanced tables. If you only have this level: with commission around 10%, double only 11 against 2-8, 10 against 2-7, 9 against 5 or 6, and soft 17 or 18 against 5 or 6. At that rate split Aces always, 7s against 2-7, 8s against 2-8 and Ace, and 6s against 3-6; the other pairs and rates are in the advanced tables.

### Order of questions each turn
1. Is it a pair I should split?
2. If not, is it a two-card total I should double?
3. If not, hit or stand from the tables above.

If `double` is not in `legalActions`, use the hit or stand table for that total.
