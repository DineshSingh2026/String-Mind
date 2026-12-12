## Advanced: exact distribution

### Where 199/216 comes from
For one card the number of balls is binomial (3 draws, 1/6): 125, 75, 15 and 1 ways out of 216 for 0 to 3 balls. With default payouts the average is `(75x2 + 15x3 + 1x4) / 216 = 199/216`. With other payouts p1, p2, p3 the return of net is `(75 x p1 + 15 x p2 + p3) / 216`. Because the net is split in proportion, any mix of card amounts has the same average, apart from cent rounding.

After commission c the return of the stake is `0.9213 x (1 - c)`: 82.92% at 10%. The expected value is negative, and no card selection, betting system, timing or seed changes it.

### Full distribution for k equal cards (return in multiples of the net stake)
Counts are out of 216 equally likely drops.

| k | outcomes: multiple (count) | standard deviation |
|---|---|---|
| 1 | 0 (125), 2 (75), 3 (15), 4 (1) | 1.113 |
| 2 | 0 (64), 1 (96), 1.5 (24), 2 (26), 2.5 (6) | 0.708 |
| 3 | 0 (27), 0.667 (81), 1 (27), 1.333 (57), 1.667 (18), 2 (6) | 0.505 |
| 4 | 0 (8), 0.5 (48), 0.75 (24), 1 (76), 1.25 (36), 1.5 (24) | 0.363 |
| 5 | 0 (1), 0.4 (15), 0.6 (15), 0.8 (65), 1 (60), 1.2 (60) | 0.240 |
| 6 | 0.667 (6), 0.833 (90), 1 (120) | 0.092 |

At a 10% commission a multiple m returns 0.9 x m of the total stake, so only multiples above 1.111 make a profit.

### Chance of being behind
Exact probability that payouts total less than stakes after n identical drops (1000 cents per card, 10% commission):

| drops | 1 card | 2 cards | 3 cards | 4 cards | 5 cards |
|---|---|---|---|---|---|
| 10 | 74.3% | 81.8% | 89.0% | 95.6% | 99.7% |
| 50 | 88.3% | 97.3% | 99.6% | over 99.9% | over 99.9% |
| 100 | 95.8% | 99.6% | over 99.9% | over 99.9% | over 99.9% |

More cards means less variance, and with a negative average less variance means being behind more reliably. Over 10 or more drops, one card keeps the chance of finishing ahead largest.

### Unequal amounts
Putting different amounts on different cards leaves the mean unchanged and only changes the shape of the distribution. Compute the exact payout of a drop as the sum over bets of `floor(part x multiplier)`, with parts from the proportional split. Using the same amount on each card and a stake whose commission is a whole cent keeps the parts exact.

### Max win
The quote tests the most favourable drop for your bets. In multiples of the net stake the best case for 1 to 6 equal cards is 4, 2.5, 2, 1.5, 1.2 and 1 with default payouts.
