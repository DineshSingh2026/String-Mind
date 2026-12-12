## Moderate: choosing the number of rows

### The row count changes the price
The options are not equal here. Default high tables:

| rows | return of net | return of stake at 10% |
|---|---|---|
| 8 | 99.06% | 89.16% |
| 10 | 99.06% | 89.16% |
| 14 | 98.98% | 89.08% |
| 16 | 98.98% | 89.08% |
| 12 | 98.79% | 88.91% |
| 13 | 97.47% | 87.72% |
| 11 | 95.94% | 86.34% |
| 9 | 93.05% | 83.74% |
| 15 | 79.87% | 71.89% |

### Rules
- Never choose 15 rows with the default table: it loses about 28 of every 100 staked, more than twice the best choices.
- Avoid 9 and 11 rows.
- For steady play pick 8 rows. 10, 14 and 16 cost about the same but swing more.
- For a long shot at a very large multiplier pick 16 rows: 1000x, which lands once in 32,768 drops (either edge bucket).

### Always check what you will be paid
Compare `terms.table` with the table you expect. If it differs (admin change or scaling), recompute before accepting:

```
return of net = sum over k of C(rows,k) / 2^rows x table[k]
```

### Session plan
Expected loss = drops x stake x (1 - return of stake). Decide the drop count first. The `path` of earlier balls has no influence on the next one.
