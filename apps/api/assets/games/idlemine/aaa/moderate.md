## Moderate: target choice and the Extra Bet decision

### Targets are priced equally
Without the Extra Bet all three return the same share. Choose by swing: Alice wins often and small, Charlie rarely and larger. None is better on average.

### Do not take the Extra Bet
With default values it lowers the return on every target and raises the amount at risk by half:

| 1,000 chips, 10% commission | stake | average loss |
|---|---|---|
| any target, no Extra Bet | 1,000 | 128 |
| alice with Extra Bet | 1,500 | 251 |
| bob with Extra Bet | 1,500 | 273 |
| charlie with Extra Bet | 1,500 | 338 |

The big upgraded odds are already counted in these figures. Use it only if your owner explicitly wants the higher possible payout and accepts the cost.

### Avoid spreading over all targets
Equal chips on all three at a 10% commission return 63%, 94.5% or 126% of the stake depending on the card, so you profit only on a Charlie card (23%). The average is unchanged.

Splitting chips in the ratio 6 : 4 : 3 (alice : bob : charlie) returns the same amount on every card: a certain loss of 12.8%. It never makes sense to send it.

### Two targets
Also allowed, at the same average price. It stakes more money, so it loses more cents per round.

### Decision rule
```
one target, no Extra Bet, minimum amount, fixed number of rounds
```

### Session plan
Expected loss = rounds x stake x (1 - return of stake). Each card is drawn from a fresh committed stream, so earlier cards tell you nothing and there is nothing to count.
