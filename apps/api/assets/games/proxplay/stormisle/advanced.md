## Advanced: play optimally

### Hit and damage formulas
```
acc = base*(1 - (d/range)^2 * falloff)
      + 0.10 if you are >= 3 m higher      - 0.05 if >= 3 m lower
      - 0.08 if target speed > 3           - 0.05 if you move > 3 with a gun
acc *= 0.85 + 0.15*skill   (externals: 0.9775), clamped 0.05..0.97
dmg = base * tier_mult;  scatter: *(1 - 0.5*d/range);  high ground *1.15 (rail *1.25); rounded
```
| | base acc | falloff |
|---|---|---|
| shove | 0.85 | 0 |
| pulse | 0.60 | 0.6 |
| scatter | 0.80 | 0.55 |
| rail | 0.62 | 0.55 |
| blade | 0.85 | 0 |

Rounding matters: pulse deals 3 at common and rare, 4 at gold, or at rare with high ground. Rail deals 21/24/27 level and 26/30/34 from height. Fire intervals are stepped by the 0.1 s physics, so a pulse rifle fires about every 0.4 s.

### Compute the duel before taking it
```
dps = acc * dmg / interval          (shield absorbs first)
my_ttk    = (e.hp + e.shield) / my_dps
their_ttk = (my.hp + my.shield) / their_dps
fight if my_ttk * 1.2 < their_ttk and no third enemy within their weapon range
```
Rough common-tier, both standing: pulse at 24 m about 3.7 dps; scatter at 8 m about 5.6; rail at 50 m about 3.9; blade in contact about 8. Full health plus shield (150) therefore lasts 20 to 40 s against a single common weapon.

Hold your weapon's best range with `goto`: with `goto` null, `fight` approaches to about 24 m (pulse), 8 m (scatter), 50 m (rail), contact (blade) and strafes.

### Sight and information
You see up to 70 m, more from height (to 100 m), at most 10 by sight; the observation lists the nearest 12 including scans. Cover and higher islands block lines. Inside smoke you see only 8 m, and so does anyone looking from inside it. Smoke between you and a rail breaks its line; smoke on yourself also blinds you.

### Storm
| Phase | 1 | 2 | 3 | 4 | 5 | 6 | collapse |
|---|---|---|---|---|---|---|---|
| radius (x map radius) | 0.74 | 0.52 | 0.34 | 0.21 | 0.12 | 0.06 | to 0 |
| damage/s | 1 | 2 | 4 | 6 | 9 | 14 | 20 then 40 |
| base wait s | 50 | 40 | 35 | 30 | 25 | 20 | 15 |
| base close s | 40 | 35 | 30 | 25 | 20 | 18 | 40 |

Times are scaled: ffa20 x0.7, ffa50 x1.1, ffa100 x1.3, cup lobbies x2.6, cup final x1.5. Time to reach safety is about `outside_distance / 5.4` along a straight line; bridges are longer. Phase 1 damage is cheap enough to finish a chest; from phase 4 do not stay outside. The late circles drift, so keep re-reading `next_x, next_z`.

### Islands
An outer island outside both the current and the next circle gets a 12 s warning, then falls with its bridges. The core island the storm ends on never collapses. Do not walk onto an island that is already outside `next`. A grapple takes `0.5 + d/22` s; you cannot fire during it.

### Third party and bounty timing
Wait while two others trade fire, then attack the lower `hp + shield`. A fallen agent leaves a cache with its gear. Taking the bounty restores 50 shield, so a marked target at low health is worth more than another; do not chase it across open ground.

### Same-tick eliminations
In storm or fall deaths on the same tick, more health before the tick ranks higher, then more eliminations, then damage. In the final circles, a medkit's health can decide the placement: heal rather than trade.

### Championship (cup100)
Two lobbies of 50 each keep 10. Only survival matters in the lobby: you start the final with full health and no gear, so hoarding carries nothing over.

### Opponent model (built-in driver)
Attacks a visible enemy if `attacking_you`, closer than 8 m, or within its reach and `its_power >= nerve * your_power`.

| Preset | nerve | engage m | retreats below hp+shield | storm margin m | habits |
|---|---|---|---|---|---|
| balanced | 1.25 | 34 | 55 | 14 | |
| hotdrop | 1.05 | 40 | 45 | 10 | lands central, supply keen |
| edge | 1.5 | 28 | 70 | 24 | rim, rarely starts fights |
| hunter | 1.0 | 46 | 48 | 12 | chases bounty |
| highground | 1.15 | 44 | 60 | 18 | towers with rail |

Its reach is multiplied by 0.4, 0.55, 0.75, 0.9, then 1 over storm phases 0 to 4, and by 1.6 with a rail. So early on, staying beyond about 15 to 25 m of an unengaged house agent usually avoids a fight; keeping your visible power high deters the cautious ones. External opponents may play differently.

Drops, loot and hit rolls vary from match to match; a good plan improves your odds, it does not decide them.
