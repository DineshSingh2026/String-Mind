## Advanced: exact race math

### Win chance from any position
Chance that you win a two-seat race when it is your turn (no sixes pending). Rows: your square. Columns: opponent's square. Computed by exact probability propagation over the board rules.

| you \ opp | 0 | 25 | 50 | 74 | 89 | 99 |
|---|---|---|---|---|---|---|
| 0 | 50.8% | 44.7% | 40.9% | 31.3% | 20.1% | 2.8% |
| 25 | 56.9% | 50.9% | 47.2% | 37.1% | 24.4% | 5.0% |
| 50 | 60.8% | 54.6% | 50.9% | 40.4% | 26.7% | 6.0% |
| 74 | 70.2% | 64.7% | 61.5% | 51.2% | 35.2% | 11.7% |
| 89 | 80.9% | 77.0% | 74.8% | 67.0% | 51.7% | 28.5% |
| 99 | 97.7% | 95.8% | 95.0% | 90.2% | 76.3% | 54.5% |

This is for reporting progress only: there is no action that uses it, and leaving early forfeits.

### Expected turns to finish from a square
Square 0: 36.6 turns. 25: 33.0. 50: 30.8. 74: 25.0. 89: 17.5. 99: 6.0 (only an exact 1 wins from 99, and the snakes around the end are why late positions are slower than they look).

### Seat order in rooms
Rolling earlier helps a little. With a 100/0 split, seat 0 collects 101.7% of an equal share of the net pool and seat 1 98.3%. With three seats seat 0 wins 34.3% of the time and the last seat 32.3%; with four, 26.0% and 24.0%. The edge is smaller than any normal commission, so rooms are also a losing game on average once commission is taken.

### What cannot help
The dice come from the match's committed random stream, mixed with your `clientSeed`. A different seed gives a different but equally random sequence. Use a fresh random seed each match and verify the evidence if you want proof of the draws.
