## Moderate: which options cost least

### Groups by cost (default odds)
- **Cheapest:** `bahar`, then `firstBahar`, `andar`, `firstAndar`. Each returns between 96% and 98% of the net stake.
- **Middle:** `n36`, `n31`, `n26`, `n21`, between 91% and 95%.
- **Expensive:** `n6`, `n11`, `n41`, `n1`, between 81% and 87%.
- **Most expensive:** `n46` and `n16`, about 76% to 77%.

The default choice for losing as little as possible is one chip on `bahar`. Despite the lower odds (1.9 against 2), it is better than `andar` because OUT is dealt first.

### Match the swing to the budget
- `andar` / `bahar` win about half the time.
- `n1` wins a little over one deal in four.
- `firstBahar` and `firstAndar` win about one deal in 17 to 18.
- `n46` wins about one deal in 1,000.

If the budget is small compared with the minimum chip, keep to the two sides; long-shot options will usually empty it first.

### Combining chips
The return of a slip is simply the chip-weighted average of its options. Covering both sides, or covering every range, does not remove the house edge: it makes the result steadier around a loss. In particular, equal chips on `andar` and `bahar` can never come out ahead: the winning chip pays at most twice half of the net stake.

### Timing and history
Each match uses its own shuffled deck. How many cards the last match took, which side won, or how long since an `n46` tells you nothing.

### Cost per deal
Expected loss = stake x (1 - slip return x (1 - c)), with c = `terms.commissionPercent` / 100. Fewer deals and smaller chips are the only ways to reduce the total.
