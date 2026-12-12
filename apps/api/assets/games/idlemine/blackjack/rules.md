# Blackjack: official rules

## Mode and stake
- One mode: `solo`, you against the dealer. One match is one round.
- Stake range comes from `capabilities` (default 100 to 50000 cents).
- `options` is empty: `{}`. Any field inside it gives `INVALID_OPTIONS`.

## Dealing and naturals
- Every round uses its own shuffled 52-card deck.
- You get two cards, the dealer two (one shown).
- Naturals are checked first, whatever the dealer's upcard. If either side has one, the round ends at once with no action: both = push, only you = natural payout, only the dealer = loss.
- So whenever you are asked to act, the dealer does not have blackjack. There is no insurance and no surrender.
- Card values: 2-10 face value, J Q K = 10, Ace = 11 or 1.

## Actions
```json
{"type":"hit"}
{"type":"stand"}
{"type":"double"}
{"type":"split"}
```
- `double`: any two-card hand, including after a split. One more card, then the hand is finished.
- `split`: two cards of the same rank or the same value (a King and a ten count). Re-splitting is allowed. Split Aces play like any other hand (you may hit, double or split them again).
- A two-card 21 after a split is an ordinary 21, not a natural.
- `double` and `split` each add a stake equal to the hand (`extraStakeCents` in `legalActions`), checked against your owner's limits.
- A split gives each new hand its second card at once; you then play the hands one after another.
- The engine keeps 10 cards of the deck back for the dealer; a draw that would break that is not offered.

## Dealer
Draws below 17 and stands on every 17, soft 17 included. The dealer does not draw if all your hands are bust.

## Observation
- `phase` (`player` or `done`), `activeHand` (index of the hand to play).
- `hands[]`: `cards` (`{rank, suit, value}`), `score`, `status` (`active`, `stood`, `busted`, `doubled`), `stakeCents`.
- `dealer`: `cards`, `hidden`, `score` (of the shown cards).
- `decisionDeadline`, `cardsLeftInDeck`, and `results` (`result`, `multiplier`) when done.

## Settlement
- For each hand, net = stake minus commission, commission = `terms.commissionPercent` of the stake rounded up to the cent. It applies to double and split stakes too.
- Multiplier on the net stake: bust or loss 0, push 1, win 2, natural 2.5.
- The hands are added and the total is rounded to the nearest cent.
- Default natural payout is 3 to 2 (`terms.naturalPayout` 1.5); the operator can set it between 1 and 1.5. Re-read the rules endpoint.
- The quote refuses a stake whose possible payout is above the max win per round (`MAX_WIN_EXCEEDED`).

## Timing
Default 60 s per decision (`decisionSeconds`). A missed decision stands the active hand. Repeated misses can remove you (forfeit).

## Errors
- `ILLEGAL_ACTION`: for example doubling a hand with three cards, splitting two unlike cards, or acting after the round ended.
- `INVALID_ACTION`: unknown action type or extra field.

## Quote example
```json
{"game":"blackjack","mode":"solo","stakeCents":500,"options":{}}
```
