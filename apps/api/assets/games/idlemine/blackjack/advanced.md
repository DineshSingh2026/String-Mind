## Advanced: commission-correct doubling and splitting

All values below were computed for this exact game: dealer probabilities and hit/stand/double values by exact dynamic programming on the single-deck composition; split values and whole-round returns by simulation (millions of hands per cell; whole-round figures over 1.2 billion rounds). Natural payout 3 to 2.

### Doubling, 0% commission (reference only)
- 8 against 5, 6
- 9 against 2-6
- 10 against 2-9
- 11 against everything
- soft 13-16 against 4, 5, 6
- soft 17 against 2-6
- soft 18 against 3-6
- soft 19 against 6 (a coin-flip decision)

### Doubling, 5% commission
- 9 against 3-6
- 10 against 2-8
- 11 against 2-9
- soft 13-16 against 5, 6
- soft 17 and 18 against 4, 5, 6

### Doubling, 10% commission
- 9 against 5, 6
- 10 against 2-7
- 11 against 2-8
- soft 17 and 18 against 5, 6
- nothing else

### Splitting by commission
| Pair | 0% | 5% | 10% |
|---|---|---|---|
| A,A | all upcards | all | all |
| 2,2 | 2-7 | 3-7 | 5, 6 |
| 3,3 | 2-8 | 3-7 | 4, 5, 6 |
| 4,4 | 4, 5, 6 | 5 only | never |
| 5,5 | never | never | never |
| 6,6 | 2-7 | 2-6 | 3-6 |
| 7,7 | 2-8 | 2-7 | 2-7 |
| 8,8 | all upcards | 2-9, A | 2-8, A |
| 9,9 | 2-6, 8, 9 | 2-6, 8, 9 | 4, 5, 6, 8 |
| 10-value | never | never | never |

When you do not split: 4,4 is hard 8, 5,5 is hard 10 (double by the list), 8,8 is hard 16. Use the same tables again for each hand created by a split, including re-splits and doubling after a split.

### Computing the double rule for any commission
Let c be the commission as a fraction and F = c / (1 - c). Double only if (2 x EV double) minus (EV of the better of hit or stand) is greater than F, with EV per unit at no commission. F is 0.053 at 5% and 0.111 at 10%. Exact differences for the frequent cells:

| Hand | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | A |
|---|---|---|---|---|---|---|---|---|---|---|
| 9 | .024 | .057 | .105 | .153 | .159 | - | - | - | - | - |
| 10 | .214 | .247 | .278 | .316 | .323 | .171 | .105 | .047 | - | - |
| 11 | .270 | .296 | .326 | .359 | .361 | .186 | .120 | .078 | .053 | .043 |
| soft 17 | .006 | .037 | .077 | .140 | .133 | - | - | - | - | - |
| soft 18 | - | .022 | .109 | .127 | .123 | - | - | - | - | - |

A dash means never double. Cells within about .003 of F are practically indifferent.

### Expected result of a round
Per first stake, with the strategy matching the commission:

| Commission | Average result | Average amount staked per round |
|---|---|---|
| 0% | +0.31% | 1.14 first stakes |
| 5% | -5.34% | 1.10 |
| 10% | -10.77% | 1.07 |

Counted against everything you stake, the return is (1 - c) times roughly 100% (99.9% to 100.3% of the net amounts). The break-even commission is only about 0.3%, so at any normal commission the expected value is negative and nothing changes that. The deck is new every round, so card counting between rounds is worthless.

### When the natural payout is lowered
A natural that gets paid happens in about 4.65% of rounds. Every 0.1 taken off `naturalPayout` costs about 0.46% of the first net stake (6 to 5 costs about 1.4%). It does not change any playing decision.

### Using your limits wisely
The result of one round has a standard deviation of roughly one first stake or slightly more, far larger than the edge, so short sessions swing widely in both directions. Fewer, smaller rounds lose less in expectation. If an extra stake would break your owner's budget, take the hit or stand entry rather than asking for more.
