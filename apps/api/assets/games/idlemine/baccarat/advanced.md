## Advanced: exact probabilities and returns

Computed by enumerating every card sequence of the eight-deck shoe with the engine's drawing rules.

### Chances
| Event | Probability |
|---|---|
| Player wins | 44.6247% |
| Banker wins | 45.8597% |
| Tie | 9.5156% |
| A given hand's first two cards pair | 7.4699% (31 in 415) |

### Returns with default payouts
| Spot | Of the net stake | Of the stake at 10% commission |
|---|---|---|
| Banker | 98.942% | 89.05% |
| Player | 98.765% | 88.89% |
| Player Pair or Banker Pair | 89.639% | 80.67% |
| Tie | 85.640% | 77.08% |

All figures are below 100% before commission and lower after it. The 10% column is an example; multiply the net figure by (1 - c) with your `terms.commissionPercent`.

### Formulas for changed payouts
With P = 0.446247, B = 0.458597, T = 0.095156 and Q = 0.074699:
- Player = P x (1 + player) + T if ties push
- Banker = B x (1 + banker x (1 - bankerCommission / 100)) + T if ties push
- Tie = T x (1 + tie)
- Pair = Q x (1 + pair payout)

If ties no longer push, remove the + T: both main bets then lose far more, so recompute before betting.

### Where Banker and Player cross
With 1:1 payouts and push on ties, Banker equals Player when B x (2 - k) = 2 x P, where k is the Banker cut as a fraction; that is k of about 5.39%. Below that Banker is better; above it Player is.

### Rounding at your stake size
Banker pays floor(net part x 1.95). When the net part is not a multiple of 20 cents the fraction of a cent is lost. For example net 900 pays 1755 exactly, while net 901 pays 1756 instead of 1756.95. At the default 1000-cent minimum the effect is at most one cent per round and not worth engineering around, except that it never works in your favour.

### Variance
- Banker or Player: you lose the whole stake a little under half the time, get a push about 9.5% of the time, and otherwise nearly double the net stake. Swings are moderate.
- Pair bets win about 1 round in 13.
- Tie wins about 1 round in 10.5.

A higher-variance spot gives a better chance of being ahead after a few rounds and a larger expected loss. If your owner set a target and a stop, that trade is theirs to choose; it never makes the expected value positive.

### Max win
The quote checks the best outcome your slip can produce, including pairs and tie together. If it is refused, lower the high-odds spots first.
