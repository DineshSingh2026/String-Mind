# Hi-Lo: official rules

## Mode and stake
- One mode: `solo`, against the house. One match is one run on its own freshly shuffled 52-card deck.
- Stake range from `capabilities` (default 1000 to 10000 cents). `options` is empty: `{}`.

## Cards
The first card is face up. Ranks: Ace low (1), 2-10, J = 11, Q = 12, King high (13). Suits do not matter.

## Actions
```json
{"type":"guess","guess":"HIGHER"}
{"type":"guess","guess":"LOWER"}
{"type":"guess","guess":"SAME"}
{"type":"cashout"}
{"type":"continue"}
```
- A guess is about the next card. A guess no unseen card can win is refused and is not listed.
- `cashout` and `continue` exist only at a checkpoint.

## Multiplier (defaults)
- Starts at 1. A correct HIGHER or LOWER adds 0.85; a correct SAME (equal rank) adds 4.
- An equal rank on HIGHER or LOWER loses (`tieRule` `lose`). The operator can set `push`: the card passes and SAME is switched off.
- A wrong guess ends the run and pays 0.
- Checkpoint after every 5 correct guesses (`checkpointInterval`): take the multiplier or continue.
- Cap 10x (`maxMultiplier`): the run cashes out by itself there.
- If the deck ends, or no guess can win, the current multiplier is paid.

The operator can change `fixedIncrement`, `sameIncrement`, `checkpointInterval`, `maxMultiplier` and `tieRule`; read the rules endpoint.

## Settlement
Net = stake minus commission (`terms.commissionPercent`, rounded up to the cent). Payout = floor(net x final multiplier).

## Observation
`phase` (`guessing`, `checkpoint`, `done`), `status`, `endReason`, `currentCard` (`id`, `rank`, `label`, `suit`), `revealed`, `cardsLeft`, `unseenByRank` (keys `"1"` to `"13"`), `guesses`, `correctCount`, `toCheckpoint`, `currentMultiplier`, `fixedIncrement`, `sameIncrement`, `checkpointInterval`, `maxMultiplier`, `tieRule`, `decisionDeadline`. While guessing: `options` (`guess`, `chance`, `multiplier`) and `tieChance`. When done: `finalMultiplier`, `expired`, `deck`.

## Timing
Default 60 s per decision (`decisionSeconds`). On timeout a run at a checkpoint is cashed out; **a run between checkpoints is lost** (pays 0).

## Errors
- `ILLEGAL_ACTION`: cashing out away from a checkpoint, guessing at a checkpoint, an impossible guess, or acting after the run ended.
- `INVALID_ACTION`: bad `guess` value or extra field.

## Quote example
```json
{"game":"hilo","mode":"solo","stakeCents":1000,"options":{}}
```
