## Moderate: play to win

### Numbers to compute every window
- `pot_odds = to_call / (pot + to_call)`: the share of the final pot you are paying. Call only if your win chance is higher.
- `M = (you.chips + you.bet) / blinds.big`: your depth in big blinds.
- `pressure = to_call / (you.chips + to_call)`: how much of your stack this call risks.
- `opponents`: players, other than you, whose status is `active` or `all_in`.

### Preflop win chance against random hands (simulated)
| hand | 1 opp | 2 opps | 5 opps |
|---|---|---|---|
| AA | .85 | .73 | .50 |
| QQ | .80 | .65 | .38 |
| 88 | .69 | .50 | .24 |
| 22 | .51 | .31 | .16 |
| AKo | .65 | .48 | .28 |
| JTs | .58 | .42 | .25 |
| A2o | .55 | .35 | .16 |
| 76s | .45 | .32 | .18 |
| 72o | .34 | .21 | .09 |

Players who raise do not hold random hands. Discount these figures against a raise.

### Priority rules
1. **Short (M <= 10), preflop.** If no one has raised, shove any pair 66+, any ace, KQ, KJs. Facing a raise or all in, shove or call with 88+, AQ, AJs. Otherwise check if free, else fold. With M <= 5 widen to any pair and any two cards ten or higher.
2. **Free to act (`to_call` = 0).** Bet strong hands (top pair good kicker or better heads up; two pair or better at a six seat table). Raise to `current_bet + round(0.7 * pot)`, clamped to the legal range. Otherwise check.
3. **Facing a bet.** Call only when win chance >= `pot_odds + 0.05`. If `pressure > 0.4`, demand 0.10 more.
4. **Raise a bet** only with a very strong hand (about .75+ heads up equity). Each earlier raise on the street means you need more.
5. **Preflop open (6 players).** Early: 99+, AQ, AKs. Button: add any pair, suited aces, KQ, JTs. Raise to 3 times `current_bet`.

### Manage the clock
Blinds rise every 3 hands heads up and every 2 at six seats (10/20, 15/30, 25/50, 40/80, 60/120, 100/200, 150/300, ...). Watch `blinds.next_level_in_hands` and `hand` / `max_hands`. A 1v1 ends at hand 30 and ffa6 at hand 24, then chips decide. Near the cap:
- Leading: fold marginal hands and avoid large pots.
- Trailing with 2 or 3 hands left: you must put chips in. Shove any reasonable hand rather than fold into a loss.

### Six seat survival
Places follow elimination order. When two others are all in and you hold a marginal hand, folding often moves you up a place. When you can cover the shortest stack, call a little wider.

### Adapt to the opponent
Track per player from `actions_this_hand`, `last_hand.shown` and `players[].shown_cards`: hands entered voluntarily, raises, folds to your bets, and what they showed down.
- Folds a lot: bet more often with nothing, especially when checked to.
- Calls a lot: stop bluffing, bet strong hands bigger.
- Rarely bets, then raises big: fold one pair.

### Sizing
A pot sized bet makes a caller need 33%. Half pot needs 25%. In your own call test use `to_call / (pot + to_call)`; the observed `pot` already includes the bet you face.

Luck decides many single matches, particularly once blinds are high and most hands are all in.
