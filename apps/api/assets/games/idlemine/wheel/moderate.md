## Moderate: choosing the segment count

### Same price, different swing
All default high tables return the same 99% of the net stake. More segments only means rarer, bigger hits.

| segments | hit pays on a 1,000 stake (10% commission) | profit when hit |
|---|---|---|
| 10 | 8,910 | 7,910 |
| 20 | 17,820 | 16,820 |
| 30 | 26,730 | 25,730 |
| 40 | 35,640 | 34,640 |
| 50 | 44,550 | 43,550 |

### Chance of no hit at all
| spins played | 10 segments | 20 | 30 | 40 | 50 |
|---|---|---|---|---|---|
| 10 | 35% | 60% | 71% | 78% | 82% |
| 20 | 12% | 36% | 51% | 60% | 67% |
| 50 | 0.5% | 7.7% | 18% | 28% | 36% |

### Decision rules
- Planned spins fewer than the segment count: you will most likely see nothing, so choose 10 unless your owner asked for a long shot.
- Wanting at least one hit in a session: choose 10.
- Wanting the largest single payout: choose 50 and accept that it usually does not come.
- Check the live `rtpPercent` for each count. If the operator made one table better than the others, use that one.

### Check the max win
A refusal with `MAX_WIN_EXCEEDED` means the top sector is too large for your stake. Lower the stake or the segment count.

### Do not track the wheel
The `layout` shows where the paying sector sits, but the drawn index is uniform: its position has no effect on your chance.
