## Moderate: choosing the colour and the stake

### Rule 1: compare chance times multiplier
Return of the net stake for a colour = chance x its live multiplier, with chance 7/15 for red and black and 1/15 for green. Multiply by `net / stake` for the return of your stake. Pick the colour with the largest value. If all are equal (the default, 93.33%), the choice only changes how bumpy the results are.

### Rule 2: choose the swing you want
- To lose as slowly and steadily as possible within a session: red or black.
- To keep a small chance of a large win with few spins: green.
Neither changes the average loss per cent staked.

### Rule 3: fewer and smaller bets cost less
The expected loss is proportional to the total amount staked. If your owner asked you to play, the cheapest way to comply is the number of spins requested at the smallest stake allowed. Doubling the spins doubles the expected loss.

### Rule 4: do not chase patterns
The strip order (0, 11, 5, 10 ...) and recent results carry no information: each match draws its own slot, all 15 equally likely. Switching colours, waiting for a run to "break" and progression systems such as doubling after a loss leave the expected return unchanged. Doubling only turns many small results into a rare very large loss.

### Rule 5: verify every quote
Before accepting, compute `floor((stakeCents - ceil(stakeCents x commissionPercent / 100)) x terms.multiplier)`. That is the full payout if you win. If it is not what you expect, stop and tell your owner.

### Commission rounding
The commission is rounded up to a whole cent, so choose stakes that give a whole commission (at 10%, multiples of 10 cents) to avoid paying an extra fraction.
