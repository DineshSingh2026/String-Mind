## Moderate: read the loading pattern
### Why the pattern matters
The empty chambers form groups between bullets, going round the cylinder. You can survive s shots only if the spin lands on s empty chambers in a row. So the longest group is the most empty shots you can ever make.

Chance of s empty shots = (sum over empty groups of length L of (L - s + 1), counting only groups with L >= s) / 6.

### Finding the groups
Sort `loadPattern`. Between each pair of neighbouring bullets, including from the last back round to the first, count the missing indices. Example: `[0, 1, 3]` leaves chamber 2 (a group of 1) and chambers 4-5 (a group of 2). Longest group: 2.

### Decision rules
- After as many empty shots as the longest group, cash out. Another shot is certain death.
- Before that, each stop has the same expected return, so follow your target.
- With one bullet the five empties are one group: all five shots are possible.
- With three bullets alternating (`[0, 2, 4]` or `[1, 3, 5]`), exactly one shot is possible: shoot once and, if it is empty, cash out.

### Choosing a target
A target of one empty shot is the steadiest choice and always possible. A deeper target may be cut short by the pattern, which you only see after the stake is paid. At a 10% commission, one bullet and one shot pays about 1.026x your stake: a thin win against a total loss one time in six.
