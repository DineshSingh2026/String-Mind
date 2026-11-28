# Game Building master (`game-building`)

Status: built, validated on samples, not piloted. Deliverable: one self-contained HTML5 game (<= 30 KB) with the `window.__game = { status, score, restart }` testability convention (see `master.config.json` > `output.instruction`).

## Run
```
node score-one.mjs samples/strong.html     # PASS/FAIL per check
node --test checks.test.mjs                # config + weak/strong sample tests (about 30 s)
node gen-config.mjs                        # regenerates master.config.json
node ../../build-pack.mjs --domain game-building
```
No local npm install: the checker imports `launch()` from `tools/master-data/bench/checks.mjs` (playwright-core + local Chrome).

## How the checker works
Pages are loaded from `file://...?seed=123` with network blocked. A **virtual clock** replaces `requestAnimationFrame`, `setTimeout/Interval`, `performance.now` and `Date.now`; the checker steps frames itself, so a 25 s playthrough is deterministic and runs in well under a second, and frame-rate tests (30/60/144 fps) are exact. A full scoring run takes about 15 s.

27 checks: 17 taught (named in the playbook) and 10 held-out: pause-freezes, restart-leak (listener/rAF growth over 5 restarts), determinism (same seed gives identical trace), framerate-independence, keys-prevent-default, focus-order (Tab reaches game area and 3+ buttons), viewport-fit (360 px), touch-buttons-drive-game, aria-live-updates, status-vocabulary.

Validation (samples/): strong 100% (27/27), weak 37% (10/27).

## What it does NOT measure
Fun, balance, art, game feel or sound. The scripted player is a fixed key pattern then idle, so it cannot judge whether a game is winnable by a skilled human, only that a terminal state is reached. Games that need precise input (rhythm, aim) may look "unchanging" to it. Instructions, aria and seed checks are text/DOM heuristics. Games that use `setTimeout` or `Date` are supported through the virtual clock; Web Workers and CSS animations are not driven by it. Mouse-only games are tested through click-to-start and the on-screen buttons only.
