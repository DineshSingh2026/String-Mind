## Moderate: choosing the guess and stopping

### Count the cards that are left
`unseenByRank` already does it. For current rank r:
- higher = sum of unseen counts above r
- lower = sum of unseen counts below r

Guess the side with more cards. When they are equal (typically a 7 on a balanced deck), either is fine. This is the same as picking the larger `chance`.

### Why SAME is a poor choice
At most 3 cards of the current rank remain, about 6% or a little more. The side you would otherwise guess is usually many times larger, and the bonus does not make up for that early in a run.

### Do not chase the biggest product
Chance times new multiplier is a tempting score, but a wrong guess ends the run, so what counts is surviving to a checkpoint.

### At the checkpoint: cash out
With the defaults, five correct HIGHER or LOWER guesses give 5.25x. Continuing means five more correct guesses just to reach the next checkpoint (9.5x), losing everything on the first miss. On average that is worth far less than the 5.25x in hand: about 1.56x. Send `cashout` every time.

### The first card
The opening card strongly affects the run: an Ace or King start is the best, a 7 the worst, because the first guess is nearly certain or nearly a coin flip. You cannot choose it or withdraw after seeing it, so it changes nothing you do; do not adjust stakes for it.

### Between runs
Each match has a new deck. Counting helps only inside the current run.

### Cost
The stake is exposed once per run, however long the run lasts. Fewer runs at a smaller stake is the only way to reduce expected loss.
