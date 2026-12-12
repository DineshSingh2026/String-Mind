## Advanced: bucket probabilities, volatility and session odds

### Bucket chance
Bucket k of n rows has chance C(n,k) / 2^n. The two edge buckets together occur once in 2^(n-1) drops.

For 8 rows: counts 1, 8, 28, 56, 70, 56, 28, 8, 1 out of 256.
For 16 rows: counts 1, 16, 120, 560, 1820, 4368, 8008, 11440, 12870, 11440, 8008, 4368, 1820, 560, 120, 16, 1 out of 65,536.

### Per drop (default high, 10% commission, 1,000 stake)
| rows | return of stake | standard deviation, in stakes | chance of profit | chance of 0.3x or less | either edge bucket, 1 in |
|---|---|---|---|---|---|
| 8 | 89.16% | 2.40 | 28.9% | 71.1% | 128 |
| 9 | 83.74% | 2.70 | 18.0% | 49.2% | 256 |
| 10 | 89.16% | 3.28 | 10.9% | 65.6% | 512 |
| 11 | 86.34% | 3.84 | 22.7% | 77.3% | 1,024 |
| 12 | 88.91% | 3.94 | 14.6% | 61.2% | 2,048 |
| 13 | 87.72% | 4.38 | 9.2% | 73.3% | 4,096 |
| 14 | 89.08% | 5.02 | 18.0% | 82.0% | 8,192 |
| 15 | 71.89% | 5.06 | 11.8% | 69.8% | 16,384 |
| 16 | 89.08% | 5.91 | 21.0% | 79.0% | 32,768 |

### Chance of being ahead (exact, flat stake)
| rows | 10 drops | 50 drops | 100 drops | cannot cover a stake within 100 drops, starting with 20 |
|---|---|---|---|---|
| 8 | 22.3% | 32.1% | 27.8% | 60.1% |
| 9 | 18.8% | 19.9% | 26.5% | 74.4% |
| 10 | 23.9% | 19.6% | 21.8% | 68.4% |
| 11 | 20.4% | 21.4% | 19.2% | 73.6% |
| 12 | 28.8% | 25.4% | 21.6% | 67.4% |
| 13 | 22.3% | 24.7% | 23.0% | 70.8% |
| 14 | 21.2% | 24.7% | 25.1% | 70.3% |
| 15 | 13.0% | 12.7% | 12.4% | 88.6% |
| 16 | 27.4% | 23.1% | 19.7% | 67.7% |

### Choosing under a goal
- Fewest runs out of money and low swing: 8 rows.
- Biggest possible multiple: 16 rows, accepting the widest swing.
- 15 rows: no goal justifies it at default values; 16 rows has a higher top and a far better return.

### Pricing a changed table
```
net  = stake - ceil(stake * pct / 100)
EV   = sum C(n,k)/2^n * floor(net * m_k) - stake
g    = sum C(n,k)/2^n * m_k
if g * (1 - c) >= 0.98: every m_k = floor2(m_k * 0.97 / (g * (1 - c)))
```
Here c is the commission as a fraction and floor2 rounds down to 2 decimals. Quoting is free, so take `terms.table` as the truth.

### Systems
Changing rows or stake according to recent buckets cannot help: every bounce is independent. The only levers are which table you buy and how much you stake in total.
