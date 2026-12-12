## Advanced: full tower math and the payout cap
### All nine rows (default)
SD is the standard deviation of the payout in net-stake units if you cash out at that row: 0.93 x sqrt(3^k - 1).

| Rows | Multiplier | Reach | SD |
|---|---|---|---|
| 1 | 2.79x | 33.33% | 1.32 |
| 2 | 8.37x | 11.11% | 2.63 |
| 3 | 25.11x | 3.70% | 4.74 |
| 4 | 75.33x | 1.23% | 8.32 |
| 5 | 225.99x | 0.41% | 14.47 |
| 6 | 677.97x | 0.14% | 25.09 |
| 7 | 2033.91x | 0.0457% | 43.48 |
| 8 | 6101.73x | 0.0152% | 75.32 |
| 9 | 18305.19x | 0.0051% | 130.47 |

### Stopping math
Holding multiplier m, one more pick pays 3m with chance 1/3: its expected value is m. So continuing and cashing out are equal until the cap intervenes.

### Where the cap changes the answer
Before each pick compare net stake x `nextMultiplier` with `maxWinCents`. If it is larger, the pick can win only the capped amount, its expected value is below what you already hold, and cashing out is strictly better. With the default cap of 500,000 cents and a net stake of 900, row 5 pays 203,391 and row 6 would be cut from 610,173 to 500,000, so stop at row 5. Larger stakes reach the cap lower. The round also ends by itself when stake x multiplier reaches the cap.

### The idle payout
Letting the first decision time out pays 0.93x of the net stake with no variance: the same average as any climbing line, without the risk. It is still a loss. Not starting a match costs nothing and beats both.

### If the admin changes the chance
With egg chance p above 1/3, recompute reach = p^k and ladder = RTP / p^k rounded down to 2 decimals (at least 1.01). When the 1.01 floor does not apply, no row returns more than the RTP.
