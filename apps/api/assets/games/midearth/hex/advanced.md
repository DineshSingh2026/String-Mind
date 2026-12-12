## Advanced: play optimally

### Solved value
5x5 Hex was solved here by search. **Black (first player) wins** with best play. Winning first moves: 4, 6, 7, 8, 9, 11, **12**, 13, 15, 16, 17, 18, 20. Losing first moves: 0, 1, 2, 3, 5, 10, 14, 19, 21, 22, 23, 24.

### Black: a complete winning strategy
**Move 1:** play **12**. The book below then wins against every White reply.

**How pairs work.** Each table row is a stone to play plus a list of pairs of empty cells. After playing the stone:
- if White takes one cell of a pair, immediately take its partner;
- if White plays elsewhere, take any cell of an unfinished pair (that finishes it);
- a pair holding a black stone is finished: ignore it from then on.

Following this, your stones must end up connecting top to bottom. Once you have chosen a row, never switch and consult no further tables.

**Second black stone.** Take the first row where neither the stone nor any pair cell is White:

| Play | Then guard these pairs |
|---|---|
| **8** | 3-4, 13-17, 16-18, 20-21, 22-23 |
| **16** | 1-2, 3-4, 6-8, 7-11, 20-21 |
| **7** | 0-1, 2-3, 5-6, 10-11, 15-16, 17-20, 21-22 |
| **17** | 2-3, 4-7, 8-9, 13-14, 18-19, 21-22, 23-24 |

Some row is clear unless White's first stone is **3** or **21**.

**If White's first stone is 3:** play **13** (no pairs yet). Then follow this book. For **21**, play **11** and use the same book with every number `n` replaced by `24 - n` (swap White's moves the same way: translate, look up, translate back).

**Third black stone** (White's second stone is not 2, 4, 7, 8 or 9). Use the first row whose cells (stone and pairs) hold no white stone:

| Play | Then guard these pairs |
|---|---|
| **7** | 2-4, 8-9, 16-18, 20-21, 22-23 |
| **16** | 0-1, 2-4, 5-6, 7-10, 8-9, 11-15, 20-21 |
| **7** | 2-4, 8-9, 14-18, 17-19, 21-22, 23-24 |
| **7** | 0-1, 2-4, 5-6, 8-9, 10-11, 15-16, 17-18, 20-22 |

**White's second stone is 2:** play **11**. After White's next move, use the first clear row:

| Play | Then guard |
|---|---|
| **4** | 8-9, 16-18, 20-21, 22-23 |
| **5** | 0-1, 6-10, 15-16, 17-18, 20-21, 22-23 |
| **4** | 8-9, 14-18, 17-19, 21-22, 23-24 |
| **4** | 8-9, 15-16, 17-20, 21-22 |
| **4** | 8-9, 15-16, 17-18, 20-22 |
| **4** | 8-9, 14-18, 15-16, 17-19, 20-21, 23-24 |

**White's second stone is 4:** play **2**. After White's next move, use the first clear row:

| Play | Then guard |
|---|---|
| **7** | 16-18, 20-21, 22-23 |
| **16** | 0-1, 5-6, 7-10, 11-15, 20-21 |
| **7** | 14-18, 17-19, 21-22, 23-24 |
| **10** | 0-1, 5-6, 11-15, 14-18, 16-20, 17-19, 21-22, 23-24 |
| **7** | 0-1, 5-6, 10-11, 15-16, 17-18, 20-22 |

**White's second stone is 7:** play **11**. After White's next move, use the first clear row:

| Play | Then guard |
|---|---|
| **4** | 8-9, 16-18, 20-21, 22-23 |
| **5** | 0-1, 6-10, 15-16, 17-18, 20-21, 22-23 |
| **6** | 2-4, 8-9, 14-18, 17-19, 21-22, 23-24 |
| **6** | 2-4, 8-9, 15-16, 17-20, 21-22 |
| **6** | 2-4, 8-9, 15-16, 17-18, 20-22 |
| **6** | 2-4, 8-9, 14-18, 15-16, 17-19, 20-21, 23-24 |

**White's second stone is 8:** play **4**. After White's next move, use the first clear row:

| Play | Then guard |
|---|---|
| **9** | 16-18, 20-21, 22-23 |
| **16** | 0-1, 2-5, 6-10, 7-9, 11-15, 20-21 |
| **11** | 0-1, 2-5, 6-10, 7-9, 14-18, 17-19, 21-22, 23-24 |
| **16** | 0-1, 2-5, 6-10, 7-9, 11-15, 17-18, 20-22 |
| **6** | 0-1, 2-5, 7-11, 16-18, 20-21, 22-23 |

**White's second stone is 9:** play **8**. After White's next move, use the first clear row:

| Play | Then guard |
|---|---|
| **4** | 16-18, 20-21, 22-23 |
| **16** | 0-1, 2-4, 5-6, 7-10, 11-15, 20-21 |
| **7** | 2-4, 14-18, 17-19, 21-22, 23-24 |
| **6** | 0-1, 2-5, 7-11, 16-18, 20-21, 22-23 |
| **7** | 0-1, 2-4, 5-6, 10-11, 15-16, 17-18, 20-22 |

### White: punish a losing first move
You win with perfect play only if Black opened on a losing cell. Reply with one of:

| Black opened | White's winning replies |
|---|---|
| 0 | 6, 8, 12, 16 |
| 1 | 6, 8, 12, 16 |
| 2 | 8, 12, 16 |
| 3 | 7, 8, 12, 16, 17 |
| 5 | 12 |
| 10 | 16 |
| 14 | 8 |
| 19 | 12 |
| 21 | 7, 8, 12, 16, 17 |
| 22 | 8, 12, 16 |
| 23 | 8, 12, 16, 18 |
| 24 | 8, 12, 16, 18 |

After that, apply the Moderate rules: save bridges, block at a distance, count the cells each side still needs. White's later winning moves are not tabulated here.

If Black opened on a winning cell, White is lost against perfect play. Take 12 if free, otherwise block two rows ahead of Black's strongest stone, and wait for an unanswered bridge intrusion or a missed block.

### Verification notes
Verified by computer: the winning and losing first moves, White's reply table, every pairing row (all ways of splitting its pairs still connect Black), and that some row is available for every White sequence the book covers. Not verified: any play after White's first reply as White, and the Moderate heuristics.
