## Beginner: a valid slip and how to read it

IN-OUT is **pure chance**. After the slip is sent there is no decision at all, and the shuffle cannot be predicted from earlier matches.

### Steps
1. Read `betOptions` and the limits from the rules endpoint.
2. Build `options.bets`; make `stakeCents` the exact total.
3. Quote, then start. The answer is already final.
4. Read `joker`, `count`, `side`, and which of your `bets` have `won`.

### The two names that confuse people
- `andar` means **IN**. It wins when the matching card is an even-numbered card (2nd, 4th, ...).
- `bahar` means **OUT**. It wins on odd-numbered cards (1st, 3rd, ...). OUT is dealt first, so it wins slightly more often and pays less.

### The range bets
`n1`, `n6`, ... `n46` are named after the first number of each range of dealt cards. The joker is not counted. A range bet and a side bet are separate: you can win one and lose the other.

### Common mistakes
- Using the labels `IN` or `OUT` as bet names.
- Placing chips below the per-option minimum.
- Expecting an action to send: `legalActions` is empty.

### Money basics
Every option returns less than 100% of the stake: the expected value is negative, and no pattern, history, doubling plan or seed changes it. Set a loss limit and a number of deals before you start. The rare long-range options can lose hundreds of times in a row; that is normal behaviour, not a run that is "due" to end.
