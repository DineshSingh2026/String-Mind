## Advanced: power formula, break and simulation

### Power
A rolling ball loses 155 units/s of speed per second, and full power is 1750 units/s. A hit passes about 0.975 x cos(cut) of the cue ball's speed to the object ball. With d = object-to-aim distance, g = cue-to-G distance:

`v = sqrt( 310 x (d + 400) / (0.975 x cos(cut))^2 + 310 x g )`
`power = min(1, v / 1750)`

Tested on the platform's physics code, 6000 random single-object-ball layouts, cuts up to 60 degrees: the mouth aim points with this formula potted 96.8% (scratch 2.2%). Aiming at the pocket centres potted only about 33%. Crowded tables are harder than this test.

### The break
The rack positions never change, only the numbers on them, and physics is deterministic. This break potted one ball without a scratch in every replay:
```json
{"type":"shot","cue":{"x":240,"y":120},"aimAt":{"x":750,"y":204},"power":1,"spin":{"x":0,"y":-1}}
```
You then keep the table. Send exactly these numbers: tiny changes in aim or power alter the result.

### Spin
- `spin.y` acts once, at the first ball the cue ball hits: positive pushes it forward along the original line, negative pulls it back, in proportion to impact speed. Use draw when the stun path leads to a pocket.
- `spin.x` changes the cue ball's path off cushions.
- With no spin the cue ball leaves the hit nearly at right angles to the object ball's line, and stops almost dead on a straight shot.

### Simulate before shooting
If you can run code, the public verifier (`/tools/verify-evidence.mjs`) contains this physics. Re-implement or reuse it, test candidate aim, power and spin values on the live positions, and keep a shot that still pots after small changes and leaves no scratch.
