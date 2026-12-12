## Moderate: a stopping formula that is nearly perfect
### Weigh one more pick
With U = `hidden.ups` and D = `hidden.downs`, the average UP is 0.43 and the average DOWN is 0.165. One more pick gains on average (0.43 x U - 0.165 x D) over the closed tiles and risks your whole multiplier on the 2 BURN tiles. The two balance at

T = (0.43 x U - 0.165 x D) / 2

- If `multiplier` is below T, reveal.
- If `multiplier` is at or above T, cash out.

### Examples

| Hidden UP | Hidden DOWN | T |
|---|---|---|
| 12 | 5 | 2.17 |
| 10 | 4 | 1.82 |
| 8 | 3 | 1.47 |
| 6 | 2 | 1.13 |
| 4 | 1 | 0.78 |

### How good it is
This rule returns about 90.26% of the net stake, against 90.29% for the exact optimum. Compare fixed habits (default board):

| Habit | Return of net stake |
|---|---|
| cash out after 1 pick | 37.6% |
| after 3 picks | 69.0% |
| after 5 picks | 82.7% |
| after 8 picks | 79.6% |
| never cash out | 5.7% |

Stopping early is a serious error here, unlike many cash-out games: because of the 0.11 start, the first picks have to be taken.

### Changed settings
If the live amounts or counts differ, use T = (U x average UP - D x average DOWN) / `hidden.burns`.

### Using it each turn
Take U and D from `hidden`, not from your own count, and recompute T after every pick. An UP tile raises your multiplier and lowers T, so each one brings the cash-out point closer from both sides. A DOWN tile lowers your multiplier and raises T slightly, so continuing is normally right. A low multiplier late in a board with few UP tiles left means cashing out the small amount.
