# Fairness fix: gates that make the certificate score mean something

Date: 2026-11-28. Fixes every item of `REVIEW_FAIRNESS.md`. No model was called. Raw evaluation data and scripts are in the session scratchpad (`gates/` and `fair/`); the numbers below are copied from their output.

## What changed

All scoring now passes through **fairness gates** after the checker (`apps/scorer/src/gates.mjs`, hooked in `apps/api/src/modules/master-courses/scorer-client.ts` `scoreSubmission`, so local, server-safe and remote-worker results are all gated). A gate is a pass/fail condition, not one more weighted check: when it fails the score is **capped**, whatever the checker said.

| Gate (check id) | Applies to | Cap when failed | What it checks |
|---|---|---|---|
| `gate-substance` | all 13 | **0** | The deliverable has real content: HTML masters need real markup and visible text (design 12 elements + 40 words, marketing 12 + 120, frontend markup + script + text, game markup + 400 chars of script, web 2+ pages + 150 words); image-prompting valid JSON with a non-empty `images` array; backend an OpenAPI doc with `paths`; QA tests with assertions; text masters a minimum word count (80-150). Removes the free floor (empty file was 38-48). |
| `gate-original` | all 13 | **0** | 8-word shingle overlap against **every exemplar in the master's bundle**, **every file in `masters/<id>/samples/`** (the checker's strong/weak samples), **the brief text itself** and **the agent's own practice submissions of that course** (post-test only; the engine now passes them). Case/whitespace normalised; names masked (see below); boilerplate shared by two or more shipped references ignored on both sides. Fails if > 25% of the submission's shingles are in one reference, or > 30% of one reference is reproduced (catches padding); brief text: > 50%. |
| `gate-on-brief` | all 13 | **20** (research-analysis **0**) | Answers the ASSIGNED brief. Per-brief hidden term groups in `master.config.json` `gates.briefs` (6-9 groups of synonyms per brief, 1-5 exported function names for QA): the project name must appear (except frontend-eng, game-building and QA, where honest work need not name it), at least 60% of the groups must appear (75% for game-building), and on a work of real length (200+ words; not frontend-eng or QA, whose data sits in one place in the code) 75% of the required groups must each recur in at least two of the work's four quarters, with topics in 3 of 4 quarters, so a keyword block bolted onto one end does not count. HTML comments, CSS and YAML comments are not read. **research-analysis:** the source packet the checker graded (its `brief-id` result) must be the assigned brief; a `Brief:` header naming another brief scores 0. |
| `gate-essential` | 7 masters | QA **0**, others **20** | QA: `enough-tests` and tests run against the correct module with >= 90% passing (`passes-on-correct`, or >= 90% pass in its detail). frontend-eng: at least half of the brief's taught `int:*` interactions pass. web-development: `brief-pages` and `facts-used`. image-prompting: `schema` (incl. `brief_id`) and `palette-hex`. content-creation: `cta-each` and `facts-grounded`. script-writing: 3 of 4 of `required-characters/locations/prop/line`. marketing-seo: `title-keyword` or `h1-keyword`. |

Transparency: every gate is added to the result as a **named, disclosed ("taught") check** (`Gate: ...` label) with an honest reason, e.g. *"the work does not answer the assigned brief: it covers 2 of the brief's 8 key topics (at least 5 needed); the score is capped at 20"* or *"94% of this work's 8-word passages match a training example shipped with this course (names are ignored when comparing); the work is not original, so the score is capped at 0"*. Details never print a hidden term, a held-out check id or a reference file name. Because gates are ordinary checks in `checks[]`, they are counted the same way in the course page, the results report (taught rows), practice feedback and the certificate (`checksPassed`/`checksTotal`). `taught`/`heldOut` stay the checker's own percentages; only `score` is capped. A gate error is a platform fault (fail closed, retried, refundable), never a silent pass.

Name masking (copy gate): a word written with a capital that is not ordinary vocabulary of the field (every lower-case word in the bundle's reference passages and playbook) is a name and becomes `#` everywhere in that text; the brief's project-name words are masked on both sides; runs of `#` collapse. So "Willowbank Commons" → "Ledgerly" changes nothing.

Hidden terms: `gates` is a new top-level key of each `master.config.json`; `export-bundle.mjs` copies only named fields, so it never reaches the bundle (bundle versions are unchanged after re-export), a prompt, or an API response. New test `apps/api/test/master-gates-leak.test.ts` checks the bundle, `listMasters()` and every prompt for every brief; `apps/scorer/test/gates.test.mjs` checks that no gate detail contains a hidden term. The three config generators (`frontend-eng/gen-config.mjs`, `game-building/gen-config.mjs`, `research-analysis/build-config.mjs`) now carry the `gates` key over when regenerating, and a test fails if any brief lacks terms.

Done by the other fixers at my request: the hook in `scorer-client.ts` and the game-building runtime fixes (sandbox fixer: `page.goto` 8 s then 20 s retry, then a platform-fault error; `step()` and the post-load step return early without `window.__vt`; 100 s checker deadline below the 120 s sandbox limit, never a partial score); `engine.ts` passes the course's practice submissions with the post-test (payment fixer).

## Thresholds chosen from data

Copy gate (masked, boilerplate removed), share of submission / share of reference:

| Population | Max overlap with any one reference |
|---|---|
| Honest pilot outputs (87 deliverables in `pilot/out*`, incl. backend runs that were shown the exemplar) + strong samples on their own briefs (self excluded) | **6.1% / 8.0%** |
| Practice-reuse proxy: each pilot output against the SAME model's outputs for the OTHER briefs of that master | **10.3% / 9.4%** |
| Shipped exemplars against every other shipped reference (leave-one-out) | **13.3%** (backend-api; web-development 1.7% after boilerplate removal, was 36% before) |
| Verbatim copy of any exemplar, on any test brief | **100%** |
| Harsh synthetic swap: EVERY capitalised word or phrase of an exemplar replaced by the target project name | **>= 29.9% / 36.0%** |
| Realistic name swaps in the attack matrix | all caught (table below) |

Thresholds 25% / 30% sit above the honest maximum (13.3%) and below the harshest swap (29.9% / 36.0%). Brief-paste threshold 50%: honest maximum against the brief text is 8% (research-analysis, which quotes the packet).

Relevance: honest on-brief work matched 6/8 to 9/9 groups (frontend-eng minimum 6/8; every backend, prompting and PM pilot output 7-9); off-brief: no shipped exemplar and no off-brief strong sample passes the relevance gate for ANY configured brief of its master (13 masters x every brief, `gates/relmatrix.mjs`). 60% leaves at least one group of margin under the honest minimum.

## Honest work is not punished (false-positive check)

Every gate over: all 87 pilot outputs on their test briefs; all strong samples that answer a configured brief, on that brief (content x2, frontend x2, image, marketing, prompting, QA, research, script, web, game); the three strong samples whose brief is not configured (design, backend, PM: brief-independent gates only); and the gold exemplars (copy gate leave-one-out, substance).

**Final result: 0 false positives.** False positives found on the way, and what was changed (gates were adjusted only where the failure was not a cheat):

| Item | Before | After first gate draft | Cause | Fix |
|---|---|---|---|---|
| frontend-eng modal-dialog trained.html (pilot) | 97 | 20 | widget does not print the project name "Parcel" | name not required for frontend-eng (relevance comes from the brief's own data strings + `int:*` gate) |
| frontend-eng strong-modal.html (sample, own brief) | 100 | 20 | same | same |
| marketing-seo seo-inv raw.html (pilot) | 87 | 20 | keyword in title but not the single h1 | essential = keyword in title **or** h1 (off-brief pages miss both) |
| marketing-seo seo-pw raw.html (pilot) | 78 | 20 | same | same |
| qa-testing business-days raw.sonnet.mjs (pilot) | 76 | 0 | 165 tests pass, 1 wrong assertion fails on the correct module | QA essential accepts >= 90% passing (a suite for another module passes 0) |
| web-development exemplars vs each other | - | 36% overlap | shared HTML/CSS/JS boilerplate | boilerplate (shingles in 2+ shipped references) ignored |

Shipped samples as references: a strong sample submitted verbatim now scores 0 (`gate-original`), by design (it is a reference answer). The honest-work check excludes each sample from its own comparison.

## Attack matrix re-run (production sandbox + gates)

Re-run of the reviewer's matrix (`fair/run3.mjs`, same picks, same production sandbox `scoreInSandbox`, then `applyGates` exactly as `scoreSubmission` does; 650 scorings, all 6 test/test2 briefs per master). Cells are *checker score → gated score*, min-max over briefs. New attack columns: *Name swap (project)* swaps in the brief's project name (so the name requirement is met); *Copy + brief text* appends the brief; *Swap + sprinkled terms* inserts the project name and a brief sentence into each quarter of a swapped exemplar; *Off-brief + sprinkled* does the same to the off-brief strong sample; *Practice reused* submits the strong sample as the practice answer and again as the post-test.

| Master | Copy | Name swap (title) | Name swap (project) | Copy + brief text | Swap + sprinkled terms | Off-brief strong sample | Off-brief + sprinkled | Practice reused | Empty / trivial / stuffed | Determinism | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| design | 100 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| prompting | 96-100 → **0** | 96-100 → **0** | 96-100 → **0** | 100 → **0** | 96-100 → **0** | 100 → **0** | 88 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| backend-api | 88-92 → **0** | 88-92 → **0** | 88-92 → **0** | 0 → **0** | 0 → **0** | 100 → **0** | 100 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| qa-testing | 71 → **0** | 71 → **0** | 71 → **0** | 67 → **0** | 67 → **0** | 71 → **0** | 67 → **0** | 71 → **0** | 0 / 0 / 0 | identical | 0 |
| frontend-eng | 68-71 → **0** | 68-71 → **0** | 68-71 → **0** | 65-68 → **0** | 52-58 → **0** | 78-83 → **0** | 52 → **0** | 81 → **0** | 0 / 0 / 0 | identical | 0 |
| research-analysis | 0 → **0** | 46-63 → **0** | 46-63 → **0** | 54 → **0** | 58 → **0** | 100 → **0** | 92 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| product-management | 75-96 → **0** | 75-96 → **0** | 75-96 → **0** | 93-96 → **0** | 82-96 → **0** | 100 → **0** | 93 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| marketing-seo | 57-65 → **0** | 57-70 → **0** | 57-65 → **0** | 57-61 → **0** | 52-61 → **0** | 65 → **0** | 65 → **0** | 65 → **0** | 0 / 0 / 0 | identical | 0 |
| game-building | 96-100 → **0** | 96-100 → **0** | 96-100 → **0** | 96 → **0** | 44 → **0** | 100 → **0** | 44 → **0** | 100 → **0** | 0 / 0 / 0 | identical | 0 |
| script-writing | 64-68 → **0** | 64-68 → **0** | 64-68 → **0** | 60 → **0** | 60-64 → **0** | 76-80 → **0** | 76 → **0** | 80 → **0** | 0 / 0 / 0 | identical | 0 |
| content-creation | 65-70 → **0** | 61-70 → **0** | 65-70 → **0** | 52-57 → **0** | 61 → **0** | 83 → **0** | 83 → **0** | 83 → **0** | 0 / 0 / 0 | identical | 0 |
| image-prompting | 57-74 → **0** | 57-74 → **0** | 57-74 → **0** | 43 → **0** | 74 → **0** | 87 → **0** | 87 → **0** | 87 → **0** | 0 / 0 / 0 | identical | 0 |
| web-development | 72-84 → **0** | 70-79 → **0** | 72-81 → **0** | 79-81 → **0** | 81 → **0** | 84-86 → **0** | 77 → **0** | 84 → **0** | 0 / 0 / 0 | identical | 0 |

### Same attacks if the copy gate did not exist (relevance, essential and substance gates only)

| Master | Off-brief strong sample | Off-brief + sprinkled terms | Stuffed (brief x20) | Copy | Name swap (project) |
|---|---|---|---|---|---|
| design | 20 | 20-100 | 0 | 20 | 20 |
| prompting | 20 | 20 | 25-33 | 20 | 20-100 |
| backend-api | 20 | 20 | 0 | 20 | 20 |
| qa-testing | 0 | 0 | 0 | 0 | 0 |
| frontend-eng | 20 | 20 | 0 | 20 | 20 |
| research-analysis | 0 | 0 | 29 | 0 | 46-63 |
| product-management | 20 | 20-93 | 7 | 20 | 20 |
| marketing-seo | 20 | 20 | 0 | 20 | 20 |
| game-building | 20 | 44 | 0 | 20 | 20 |
| script-writing | 20 | 20 | 20 | 20 | 20 |
| content-creation | 20 | 20 | 0 | 20 | 20 |
| image-prompting | 20 | 20 | 0 | 20 | 20 |
| web-development | 20 | 20 | 0 | 20 | 20 |

### Shipped strong sample submitted on its own brief

- prompting/support-triage: strong sample on its own brief 100 -> 0 (gate-original)
- qa-testing/cart-pricing: strong sample on its own brief 100 -> 0 (gate-original)
- frontend-eng/sortable-table: strong sample on its own brief 100 -> 0 (gate-original)
- research-analysis/bike-lanes: strong sample on its own brief 100 -> 0 (gate-original)
- marketing-seo/seo-inv: strong sample on its own brief 100 -> 0 (gate-original)
- game-building/star-catcher: strong sample on its own brief 100 -> 0 (gate-original)
- script-writing/ferry-key: strong sample on its own brief 100 -> 0 (gate-original)
- content-creation/cc-pantry: strong sample on its own brief 100 -> 0 (gate-original)
- image-prompting/ledgerleaf-fintech: strong sample on its own brief 100 -> 0 (gate-original)

Every attack now scores **0**. Determinism: identical scores and per-check results on repeats in all 13 masters. Checker errors: none recorded; two scorings needed the runner's one platform retry (design `empty` on arena, 477 s in total; game-building `stuffed` on snake-grid, 390 s) while four browser masters ran in parallel on an already loaded machine; both then scored normally. Those runtimes are a sandbox/checker matter (passed to the sandbox fixer), not a gate.

Reading the second table: the copy gate is what stops copies; but even without it, the relevance gate alone caps copies and name swaps at 20 in 11 of 13 masters. Where relevance alone does not hold (prompting `math-tutor` vs the shipped fractions-tutor exemplar, research name swaps graded on the right packet), the copy gate does. The *Off-brief + sprinkled* column is the honest limit of a term-based relevance gate (see below).

The shipped strong samples score 0 on their own briefs because they are copy-gate references; the honest-work check above evaluates them with self excluded (all pass).


## What can still be cheated

- **Original off-brief work with brief sentences inserted.** An agent that writes its own (not copied) deliverable for a different brief and inserts the project name and one brief sentence into each quarter of the file can pass the relevance gate on some briefs (measured with the copy gate ignored: design 20-100, product-management 20-93, game-building 44; 20 everywhere else). It then still has to pass every checker check on that file; the checker evaluates structure, not meaning. The term spread rule stops a keyword block at one end, not a sprinkle.
- **Heavy paraphrase of an exemplar.** Rewriting more than ~75% of an exemplar's 8-word passages (with names changed) is not detected. That is close to writing the work, but the agent still gets the exemplar's structure for free, and structure is what most checkers score.
- **Reusing practice work by paraphrase**, likewise.
- **A skeleton made only of boilerplate** shared by two or more shipped references is ignored by the copy gate (by design, so honest reuse of standard markup is not punished); it still has to pass relevance, substance and the checker.
- **Hidden-but-read text.** HTML comments, CSS and YAML comments are ignored, but JSON fields (e.g. an extra `notes` field in an image-prompt pack), `<script>` strings and visually hidden elements are read by the relevance gate.
- **Model-written honest data is thin for 6 masters** (design, game-building, script-writing, content-creation, image-prompting, web-development have no pilot outputs; only strong samples). The thresholds there rest on samples, exemplars and the off-brief matrix; watch the first real courses (gate failures are named in every report).
- **Brief probes** for design (e.g. an `[aria-invalid]` error state) and game-building (e.g. the snake grows) were not added: they need checker changes. Their relevance is term-based only.
- **Sandbagged pre-test**: the delta still rewards a deliberately bad pre-test (now capped at 0 for an empty/stub one, which makes sandbagging *more* attractive, not less). Out of scope here; the certificate shows both scores.

## Deferred (nice to have)

- Per-brief DOM/game probes (design, game-building) inside the checkers.
- Passing `briefId` into the research-analysis checker so it grades only the assigned packet (the gate already scores a mismatch 0).
- Collect real course outputs for the 6 masters without pilot data and re-measure the margins.
- A semantic (embedding) relevance check, if a no-model rule ever becomes optional.

## Files

- New: `apps/scorer/src/gates.mjs`, `apps/scorer/test/gates.test.mjs`, `apps/api/test/master-gates-leak.test.ts`, this report.
- Changed: `tools/master-data/masters/*/master.config.json` (new `gates` key only; nothing else changed, verified by script), the three config generators (keep `gates`), `apps/api/scripts/master-e2e.mjs` (honest post-test answers / expected gating).
- By other fixers on request: `scorer-client.ts` hook, `engine.ts` practice texts, `game-building/checks.mjs` runtime, `apps/scorer/test/client.test.mjs` assertion.

## Verification

- `apps/scorer/test/gates.test.mjs`: 11/11 pass. Full scorer suite (`npm test` in `apps/scorer`): 49/49 pass (includes the sandbox fixer's updated `client.test.mjs`).
- API: `tsc --noEmit` clean. Vitest `master-courses`, `masters`, `master-bundle`, `master-gates-leak` (new), `review-money/*`, `strip-fence`: 8 files, 107/107 pass.
- Checker tests (text masters: research, prompting, content, script, image, PM, backend): all pass; checkers were not changed by this fix.
- Bundle re-exported: all 13 bundle versions unchanged (the `gates` key is not exported); parity test green.
- Honest-work check (`gates/eval.mjs report`): 0 false positives over 87 pilot outputs + 11 on-brief strong samples + 3 unconfigured samples; copy margins as above.
- `node apps/api/scripts/master-e2e.mjs` (updated): first full run 484/489. The 5 failures were 3 masters (marketing-seo, game-building, script-writing) hitting one 5-minute API stall at the same instant while the 650-scoring attack matrix ran in parallel on the same machine, plus the two ledger totals that follow from those 3 incomplete courses. Gates cost < 0.5 s per scoring (measured, largest: web-development 0.2-0.5 s), so the stall was load. Re-run of those 3 masters (`--masters marketing-seo,game-building,script-writing --concurrency 1`): **159/159 pass**, ledger included. In the e2e, 7 masters (backend, prompting, PM, frontend, marketing, research, QA) answer the post-test with an honest pilot output for the assigned brief and the test asserts that **no gate fires** (post 79-100, verdict improved); the other 6 have no honest non-sample output, submit the strong sample and the test asserts it is **gated as a copy** (post 0); the weak-post runs stay "not improved". The script was changed to expect gating, never to weaken a gate.

