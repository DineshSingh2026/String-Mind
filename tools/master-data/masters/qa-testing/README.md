# QA & Testing master (`qa-testing`)

Status: built and validated (checker, 9 briefs, 9 fixtures with 14-17 mutants each, pack). Not yet piloted with a model.

## Deliverable
One ES-module test file using `node:test` + `node:assert`, importing the module under test as `./subject.mjs`. The brief embeds the module source; at scoring time the harness copies the matching fixture to `subject.mjs` next to a copy of the test file.

## Run
```
node tools/master-data/masters/qa-testing/score-one.mjs <test-file.mjs> [--fixture <id>]
node --test tools/master-data/masters/qa-testing/checks.test.mjs      # ~60 s, self-tests incl. weak/strong
node tools/master-data/build-pack.mjs --domain qa-testing              # builds knowledge-library/qa-testing/_pack
```
The fixture is auto-detected from the exported names the test uses (or `--fixture`, or a `fixture: <id>` comment). Programmatic: `scoreFile(file, { fixture })`. About 6 s per file on this machine.

## What the checker does (offline, deterministic, no model)
1. Runs the file against the correct module (must pass) with `--experimental-test-coverage` (line and branch %).
2. Applies each hand-written mutant (`fixtures/<id>.mutants.mjs`: find/replace on the source, validated to apply exactly once) in its own temp dir; a mutant is killed if the test run fails. Mutation score = killed / total.
3. Re-runs each named test alone (order independence), and scans the test file statically for smells.

21 checks: 12 taught (passes, node:test imports, >= 8 tests, every test asserts, line >= 95, branch >= 90, mutation >= 75, error paths tested, no sleeps, descriptive unique names, no only/skip, focused tests) and 9 held-out (not in the playbook: mutation >= 92, every function targeted, tests independent, no duplicate bodies, strict assertions without tautologies, throws/rejects carry a matcher, no over-mocking, no wall-clock/randomness, edge inputs). Held-out share 43%.

## Fixtures (`fixtures/`)
| brief set | fixtures |
|---|---|
| test | signup-validator, cart-pricing, business-days |
| test2 | csv-parser, order-state-machine, semver-compare |
| practice | token-bucket, text-utils, lru-cache |

`fixtures/_reference/<id>.test.mjs` is a strong reference suite per fixture; each kills 100% of its mutants (so no mutant is equivalent) and scores >= 90%.

## Validation
Strong sample (`samples/strong.mjs`): 21/21 (100%). Weak sample (`samples/weak.mjs`: shared state, sleep, loose asserts, no error tests): 7/21 (33%). All nine reference suites >= 90%.

## What the checks do NOT measure
- Whether the tests are readable, well organised or well named beyond a 2-word minimum; taste and clarity.
- Mutants are hand-written (15 +/- per module), a small sample of possible faults; a suite could kill them all and still miss other bugs. Mutation score is a proxy.
- Smell checks are regex heuristics (edge inputs, determinism, tautologies, mocking, duplicate bodies); they can be fooled and can false-flag.
- Order independence is tested by running tests alone (first 16 named tests), not by randomised ordering.
- Only pure JavaScript modules with node:test; no async/DOM/network testing, no other frameworks (Jest/Vitest/Playwright knowledge is in the pack but is not scored).
- Tests that import anything other than `./subject.mjs` fail by design (single-file deliverable).
