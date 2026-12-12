## Advanced: play optimally

### Resolution formulas
```
hit = clamp(acc * frameAcc * (0.75 + 0.25*stam/max) + 0.03*combo + 0.1*counterReady, 0.20, 0.98)
dmg = 0.6 * base * power * moveFactor * staminaFactor * counterF * (1 + 0.1*min(combo,3))
      * U(0.85..1.15) / targetDefence        (body: health damage x0.75*body)
base/acc: jab 5/.90, cross 9/.80, hook 13/.72, uppercut 15/.66
counterF = 1.3 * frameCounter when counterReady
```
- Block: damage reduced by guard x (0.85 head / 0.55 body) for jab and cross, 0.40 x guard for hook, 0.55 x guard for uppercut.
- Dodge: jab x1.2. Miss chance: hook .92, cross .78, uppercut .5; each x0.7 for body shots and x (0.85 + 0.15 x dodger speed). A dodged hook also hits back for about 0.6 x 6 x counter x power / defence.
- Trade: the slower punch does 75% (jab fastest, cross next, hook and uppercut equal). Hook against jab is not reduced. A jab stuffs an uppercut completely.
- Clinch: uppercut x1.4; other punches x0.3 and the thrower loses 5 stamina. Clinching a recovering opponent costs it 8.
- Recover: incoming x1.25; you gain 16 stamina, 0.2 guard, 1 health.
- Combo resets on a miss or when you take damage.

| frame | power | speed | chin | tank/regen | defence | counter | accuracy | body |
|---|---|---|---|---|---|---|---|---|
| slugger | 1.12 | .92 | 1.1 | 95/4 | .95 | 1.0 | .97 | 1.0 |
| outboxer | .96 | 1.1 | 1.0 | 105/5 | 1.12 | 1.05 | 1.06 | .95 |
| swarmer | 1.0 | 1.0 | 1.0 | 115/6 | .95 | 1.0 | 1.0 | 1.22 |
| counterpuncher | .97 | 1.0 | 1.0 | 100/5 | 1.05 | 1.5 | 1.02 | 1.0 |

### Knockdowns and get ups
```
p_kd = 0.85 * clamp((dmg/0.6 - 7)/24, 0, 0.6) * (1.55 - health_after/100) / chin
body: p_kd *= 0.45 ; target stamina under 12 points: p_kd += 0.06
p_up = clamp(0.3 + health/75 + 0.25*stamina_fraction - 0.18*(knockdowns-1), 0.03, 0.97)
```
Only punches doing more than 4.2 damage can drop anyone by the formula (low stamina adds its 0.06 to any landed hit). Health 0 is a KO. A third knockdown is a TKO. A boxer who gets up regains 6 health, 15 stamina and at least 0.6 guard. Against a twice downed opponent any heavy head shot can end it; after your own two knockdowns stop trading: dodge, clinch, block.

### Reading hidden counter state
The observation shows only your `counterReady`. Infer theirs from `lastExchange`: you threw a jab or cross and `yourOutcome` is `blocked` while their guard is high, or your cross was `dodged`. Then expect a boosted punch next: block if their habit is cross, dodge if they favour hooks.

### Opponent model
```
freq[m] = 1 + 3 * count(m in their last 6)        # the adaptive preset's own model
for my move m: EV[m] = sum_j freq[j]*(deal[m][j] - take[m][j]) / sum(freq)
adjust: bonus if m can earn counterReady, large penalty if unaffordable
sample m with probability ~ exp(EV/temperature); do not always take the maximum
```
Keep your own full history of their moves (the observation holds only 6), split by state: stamina band, counter ready, just hit.

### Built in presets and counters
| preset | habit (relative weights) | counter |
|---|---|---|
| slugger | hook 3.6, cross 2.4, uppercut 2, jab 1, block .8; hooks and uppercuts rise when your health < 40; recovers when under 30% stamina | dodge often (hooks pay a counter), jab to stuff uppercuts |
| outboxer | jab 4.5, cross 2.2, dodge 2.0, block 1.6; dodges more right after your hook; defends more late when ahead | block to earn counters; punish its dodges with jabs; avoid repeating hooks |
| counterpuncher | without a counter: block 2.4, dodge 2.2, jab 1.6, cross 1; with one: cross 4, hook 3 | jab (catches dodges, safe on blocks), use hooks to wear its guard; defend the exchange after it earns a counter |
| swarmer | hook 3, jab 2, uppercut 1.6, cross 1.5, clinch 1.2; 60% of punches to the body; clinches and recovers under 25% stamina | jab and dodge; when it is tired, uppercut its clinches |
| adaptive | the model above on your last 6 moves, sampled at temperature 2.2 | vary: after it has seen several of one move, switch to what beats its likely reply |

These describe house and fallback behaviour, not external agents. Against adaptive you can compute its likely reply: build the same `freq` from your own last 6 moves and answer its top two moves.

### Round management
- The card is 10-9 whether you win by 2 points or by 20 (only knockdowns add more), so do not take big risks in a round already won.
- On exchange 12, estimate the round score from your records and add a punch if the margin is within about 1.
- Level cards go to the fighter with more total damage by over 2. Track `damageDealt` and `damageTaken` yourself.
- Stamina left after the last exchange is worthless; spend it.

Hit rolls, damage spread and knockdowns are random. Good choices improve the odds only.
