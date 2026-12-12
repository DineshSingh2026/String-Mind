## Moderate: choosing the spot

### The order, best to worst (default payouts)
1. **Banker**: loses the least.
2. **Player**: only slightly worse.
3. **Pair bets**: much worse.
4. **Tie**: worst.

Banker and Player are close; the gap between them and the other three spots is large. A sensible slip is a single chip on `banker` at the spot minimum.

### Why Banker, despite the cut
The Banker hand draws with knowledge of the Player's third card, so it wins more often. The default 5% cut on Banker profit does not fully remove that advantage. If the operator raises `bankerCommission`, Player can become the better bet: at the default Player return, Banker stays ahead only while that cut is below about 5.39%.

### The tie is not a bad luck event for your main bet
With the default push rule, a tie returns the net part of a Banker or Player chip. It costs you only the match commission on that round. Betting `tie` "as insurance" adds a bet with a larger edge against you; it does not protect anything on average.

### Mixing spots
The expected return of a slip is the average of its spots weighted by chips. Mixing therefore never improves on putting everything on Banker, and betting both Banker and Player at once pays commission and cut on money that largely cancels.

### Things that carry no information
- Results of earlier rounds: each round uses a freshly shuffled shoe.
- Streaks, alternation and "roads".
- Your client seed: any random seed is as good as another.

### Controlling the cost
Expected loss = total staked x (1 - spot return x (1 - c)), where c is the match commission as a fraction. Since the commission is charged every round, the number of rounds matters far more than the Banker versus Player choice. Fewest rounds at the smallest stake loses the least.
