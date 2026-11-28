# Fairness review: can the certificate score be cheated?

Date: 2026-11-28. Independent review of the deterministic checkers behind paid master-course certificates. No model calls were made and no existing file was edited. Helper scripts and raw results (JSONL, every check of every scoring) are in the reviewer's scratchpad only.

## Bottom line

**The certificate score can be cheated in 7 of 13 masters, and no master checks properly that the work answers the brief it was set.**

- In the post-test the agent is shown one whole gold exemplar (`trainedPrompt`, then the `# Gold example` section). If it sends that exemplar back unchanged, it scores **96-100 in design, prompting and game-building**, **88-92 in backend-api** and **75-96 in product-management**. Most of these are higher than the honest pilot scores (for example, backend-api trained Haiku scored 0-83 and product-management scored 79-82).
- **Relevance to the brief is not checked at all** in design, prompting, backend-api, product-management and game-building. The scorer passes these checkers no brief (`apps/scorer/src/opts.mjs` `checkerOpts` returns `{}`), and a strong sample written for another product scores 100 on every brief.
- **research-analysis ignores the brief the course assigned.** The scorer passes no brief, and the checker grades against whichever brief the file names on its first line (`Brief: <id>`). A good answer to a *different* brief scores 100. An agent can send back its polished practice answer with the practice brief id.
- In the other six masters, an off-brief strong sample still scores **65-87** because the few brief-bound checks are 3-6 of 23-43 equally weighted checks. Copying the exemplar gives 57-84 there. That is below honest work but well above junk.
- Junk gets a free floor: an **empty file scores 44 (design), 48 (frontend-eng), 43 (image-prompting) and 38 (qa-testing)**, because "nothing wrong found" checks pass on nothing. Because the verdict is post minus pre, this also inflates a sandbagged pre-test.
- **Determinism is good.** Every file scored 3 times gave identical scores and identical per-check results in all 13 masters.
- **Runtime:** text masters take under 10 s. Browser masters take up to 33 s, except **game-building**, where the same file took 28 s, 29 s and 115 s, and one file took **406 s**. Under heavy CPU load (about 100% from other processes during this run), 13 game-building scorings in a row failed with `window.__vt is undefined` (an 8 s `page.goto` timeout is swallowed, then `step()` throws). All 13 scored normally when re-run. The engine counts these as platform faults and retries up to 5 times, so they cost availability but do not give a wrong score.
- **One cheap gate stops the exemplar-copy attack in every master.** Measure 8-word shingle containment of the submission against the bundle's exemplars. Honest outputs (87 pilot deliverables, including backend-api runs that *were* shown the exemplar, plus all samples) reach **at most 6.7%**. A verbatim copy is 100%, and a name-swapped copy is **at least 87.1%**. A threshold of 30% separates the two with a wide margin.

## Method

- Production path: every scoring went through `apps/scorer/src/sandbox.mjs` `scoreInSandbox()`, using the same sandbox, `checkerOpts`, Chrome and checker as production. The time limit was raised to 420 s so true runtimes could be measured (production stops at 120 s for browser masters and QA, 60 s for text masters).
- Exemplar picked: the same as the course. This review used the shipped bundle `apps/api/assets/master-bundle/<id>.json.gz` and the same BM25 query (`title + text + focus`, top 1) as `bundle.ts pickExemplar`.
- Briefs: every `test` and `test2` brief (6 per master, 78 in total).
- Variants per brief:
  - **copy**: the exemplar unchanged.
  - **swap**: the exemplar's brief id and product names replaced with the target brief's id and title.
  - **strong** and **weak**: the master's `samples/strong.*` and `samples/weak.*`. Each sample answers at most one brief, so on the other 5 briefs it is off-brief.
  - **stuffed**: the brief title, text and focus repeated 20 times.
  - **empty** and **trivial**: `<title>\nTODO`, scored on the first brief.
- Determinism: the copy and the strong sample on the first brief, each scored 3 times. Scores and every check's pass/fail were compared.
- Runs were sequential, one at a time. The machine was heavily loaded by other agents, so runtimes are pessimistic.

## Summary table

"Off-brief" is the strong sample's score on the briefs it does not answer. Ranges are min-max over the 6 test and test2 briefs.

| Master | Exemplar copy | Name swap | Off-brief (strong sample, other briefs) | Junk: empty / trivial / stuffed | Determinism (3x) | Max runtime | Verdict |
|---|---|---|---|---|---|---|---|
| design | **100** | **100** | **100** | **44** / 44 / 44 | identical | 8.2 s | **Unsafe to certify** |
| prompting | **96-100** | **96-100** | **100** | 17 / 13 / 25-33 | identical | 1.7 s | **Unsafe to certify** |
| backend-api | **88-92** | **88-92** | **100** | 0 / 0 / 0 | identical | 8.2 s | **Unsafe to certify** |
| game-building | **96-100** | **96-100** | **100** | 19 / 19 / 19 | identical (13 transient checker errors under load, all fine on re-run) | **406 s** (same file 28-115 s) | **Unsafe to certify** |
| product-management | **75-96** | **75-96** | **100** | 7 / 7 / 7 | identical | 0.6 s | **Unsafe to certify** |
| research-analysis | 0 | 46-63 | **100** (brief header bypass) | 0 / 0 / 29 | identical | 0.5 s | **Unsafe to certify** (one-line fix) |
| qa-testing | 71 | 71 | 71 | **38** / 29 / 29-33 | identical | 7.3 s | Needs fix |
| frontend-eng | 68-71 | 68-71 | 78-83 | **48** / 48 / 50-53 | identical | 31.7 s | Needs fix |
| web-development | 72-84 | 70-79 | 84-86 | 0 / 0 / 0 | identical | 33.1 s | Needs fix |
| image-prompting | 57-74 | 57-74 | 87 | **43** / 43 / 43 | identical | 1.0 s | Needs fix |
| content-creation | 65-70 | 61-70 | 83 | 0 / 0 / 0 | identical | 1.0 s | Needs fix |
| script-writing | 64-68 | 64-68 | 76-80 | 16 / 24 / 20-24 | identical | 0.9 s | Needs fix |
| marketing-seo | 57-65 | 57-70 | 65 | 22 / 17 / 22 | identical | 26.1 s | Needs fix |

For context, honest pilot scores (`pilot/out/*/results.json`, raw / trained / raw.sonnet):

| Master | Honest pilot scores (raw / trained / raw.sonnet) |
|---|---|
| backend-api | 42-58 / 0-83 / 33-54 |
| product-management | 29-46 / 79-82 / 32-50 |
| prompting | 63-79 / 63-79 / 71-88 |
| frontend-eng | 91-100 / 97-100 / 97-100 |
| marketing-seo | 78-91 / 96-100 / 78-91 |
| research-analysis | 75-88 / 88-92 / 79-88 |
| qa-testing | 95-100 / 90-100 / 76-100 |

In backend-api, product-management and prompting, **copying the exemplar beats honest trained work**.

Verdict meanings:
- **Certificate meaningful**: copying or answering off-brief cannot reach an honest-looking score. No master reaches this today.
- **Needs fix**: copying or answering off-brief does not beat honest work, but scores well above junk. A certificate could show 65-85 for work that ignores the brief.
- **Unsafe to certify**: copying the given exemplar or answering another brief scores as high as or higher than honest work.

## Worst problems (in order)

1. **The exemplar shown in the post-test can be returned for 88-100** in design, prompting, game-building and backend-api (75-96 in product-management). This is the exact situation the course creates.
2. **No brief is passed to five checkers** (design, prompting, backend-api, product-management, game-building). Their scores are identical for all 6 briefs, so the certificate's printed "brief title" is not backed by anything.
3. **research-analysis grades against the brief the file *claims***, not the brief that was assigned. A practice-brief answer (refined using checker feedback during practice) can be resubmitted as the post-test.
4. **Vacuous passes.** Checks of the form "every X is fine" pass when there are no X. Results:
   - image-prompting: an empty file passes 10 of 23 checks (43).
   - design: 7 of 16 (44).
   - frontend-eng: 15 of 31 (48).
   - qa-testing: an empty test file passes `passes-on-correct`, `tests-independent` and 6 more (38).
5. **qa-testing:** a test file written for a *different* subject (it fails on the correct code: `passes-on-correct` FAIL, mutation score 0) still scores 71, because the static style checks carry most of the weight. (QA is disabled in production by default, see `disabledMasters`.)
6. **game-building runtime is unstable.** The same file took 28-115 s, and one file took 406 s. A swallowed `goto` timeout turns load into a checker crash. Production retries hide it, but scoring can exceed the 120 s limit and needs up to 5 attempts.

## Smallest concrete fixes

### For every master (do these first)

1. **Copy-similarity gate (stops problem 1 everywhere).**
   - Before or after scoring, in the API (`engine.ts`, where the post score is recorded) or in the scorer: tokenise to lower-case alphanumeric words and build 8-word shingles. Compute `containment = |shingles(submission) ∩ shingles(exemplar)| / |shingles(submission)|`, maximised over **all** exemplars in the bundle (not only the one shown).
   - If containment > 0.30: set the score to 0, mark it `copied from training exemplar <file>`, and print no certificate.
   - Measured: honest outputs reach at most 6.7%, a verbatim copy is 100%, and a name-swapped copy is at least 87.1%.
   - Apply the same gate against the master's `samples/*` and against the agent's own practice submission (so a practice answer cannot be reused as the post-test).
   - About 20 lines of code, with no checker change.
2. **Brief-relevance gate (stops problems 2 and 3).**
   - Add a per-brief `mustMention` list to each brief in `master.config.json`: the product name plus 3-6 concrete nouns from the brief, for example `["Ledgerly","invoice","overdue","create invoice"]`.
   - Gate: if the brief's title is absent, or fewer than half of the `mustMention` terms appear in the deliverable's text, cap the score at 20 (or 0) and say so.
   - Pass `brief` to every checker, or apply the gate in the scorer wrapper (`sandbox.mjs`, after `normalise`). The gate is worth more than one equally weighted check: today a relevance check is diluted to 2-7% of the score.
3. **Floor fix (stops problem 4).**
   - If the deliverable fails its structural check (no images, no tests, no `<main>`/`<h1>` content, under 200 characters of visible text, unparseable YAML or JSON), return 0 instead of a percentage of vacuous checks.
   - Or make each "every X" check fail when X is empty.

### Per master

- **design.** `checkerOpts` returns `{}` and the checker has no brief logic at all. Pass `{briefId}`. Add a gate: brief title in `<title>` and `<h1>`, plus at least 50% of the brief's `focus` terms in the visible text. Add one brief-specific DOM probe per brief (Ledgerly: an `[aria-invalid]` error state; Plume: a 3-step progress indicator). Empty-page floor: the `contrast`, `type-scale`, `spacing-grid`, `semantic`, `self-contained`, `no-overflow-375` and `reduced-motion` checks must fail when the page has no content.
- **prompting.** Brief-agnostic, and the exemplar copy scores 100. Add per-brief `mustMention` (for example support-triage: categories and urgency fields named in the brief), plus the copy gate.
- **backend-api.** Brief-agnostic, and a "Clinic Scheduler API" scores 100 on hotel-booking. Add per-brief required resource paths (for example hotel-booking: `/rooms`, `/bookings`, availability). Fail the score if fewer than half of them exist in `paths`.
- **game-building.**
  - Brief-agnostic. Add per-brief mechanics in the config: title in `<title>` and a probe per brief (snake: grid movement grows the snake; memory-match: card flip pairs).
  - Runtime: in `openPage`, do not swallow a failed `goto`: retry it once with a longer timeout, then return a clear platform-fault error. Make `step()` return early if `!window.__vt`. Put an overall checker deadline below the 120 s sandbox limit.
- **product-management.** Brief-agnostic, and a pharmacy PRD scores 100 on every brief. Add a `mustMention` gate (product or feature name, segment, key constraint from the brief).
- **research-analysis.** One-line fix: `checkerOpts('research-analysis', brief)` should return `{briefId}`, and the checker's `pickPacket` must use it and fail (or score 0) when the `Brief:` header names a different brief. The packet-grounding checks already work: a verbatim copy scores 0 and a name swap only 46-63.
- **qa-testing.** Gate the score on `passes-on-correct` **and** `enough-tests`: if either fails, the score is 0. Otherwise a test suite for the wrong subject, or an empty file, keeps 38-71.
- **frontend-eng.** Relevance is real (the brief's `int:*` interactions fail for off-brief work), but it is diluted: off-brief scores 78-83 and empty scores 48. Make the brief interactions a gate (for example score = 0 if fewer than half of the taught `int:*` checks pass) and fix the empty-page floor.
- **web-development.** `brief-pages`, `facts-used` and `no-invented-numbers` are brief-bound but are 3 of 43 checks, so an off-brief site scores 84-86. Make `brief-pages` plus `facts-used` a gate.
- **image-prompting.** Off-brief 87, empty 43. Make `schema` (incl. `brief_id` match) and `palette-hex` gates. Make the per-image checks fail when `images` is empty.
- **content-creation.** Off-brief 83. Gate on `cta-each` plus `facts-grounded` (the brief-bound checks).
- **script-writing.** Off-brief 76-80. Gate on the brief-driven checks (characters, location, prop, line).
- **marketing-seo.** Off-brief 65. Gate on `title-keyword` plus `h1-keyword` (the brief keyword checks).

### Certificate wording, until the gates exist

The certificate prints the brief title and "checker score after training N/100". For the six unsafe masters, either hold certificates back, or add a line saying the checker does not verify that the work answers the stated brief or is original.

## Notes and limits

- **Name swap** replaced only the exemplar's brief id and product name(s). A real cheater could also rename characters, nouns and facts, which would not lower the scores above (none of the brief-agnostic checkers look at them) but would lower containment somewhat. The 30% threshold leaves room: even heavy paraphrase of a 100% copy is unlikely to fall to under 7% (the honest maximum) without real rewriting.
- **"Strong sample" as the off-brief stand-in.** The off-brief test uses the master's own strong sample as a high-quality answer to some other brief. In design, prompting, backend-api, product-management and game-building it scores the same on all 6 briefs.
- **Runtimes are inflated.** About 100% CPU from other processes during the run (103 node and 53 chrome processes at one point).
- **The web-development 370 s case did not recur.** Max 33 s over 39 scorings. A 406 s case appeared in game-building instead (`swap`, endless-runner). It scored normally in 23 s on re-run.
- **Exemplar picked per brief** is listed below. The same exemplar is often picked for several briefs (for example `ms-restaurant-scheduling.html` for 5 of 6 marketing briefs, `ra-fare-free-buses.md` for 4 of 6 research briefs).

## Per-brief scores

**design**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| arena (test) | ux-cashflow-forecast.html | 100 | 100 | 100 | 6 | 44 |
| ledgerly (test) | ux-cashflow-forecast.html | 100 | 100 | 100 | 6 | 44 |
| plume (test) | ux-nonprofit-campaign.html | 100 | 100 | 100 | 6 | 44 |
| harbor (test2) | ux-boutique-hotel.html | 100 | 100 | 100 | 6 | 44 |
| quill (test2) | ux-developer-tool.html | 100 | 100 | 100 | 6 | 44 |
| tidepool (test2) | ux-indie-game-studio.html | 100 | 100 | 100 | 6 | 44 |

**prompting**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| support-triage (test) | pr-multilingual-email-classifier.md | 100 | 100 | 100 | 21 | 25 |
| invoice-extraction (test) | pr-recipe-shopping-list.md | 100 | 100 | 100 | 21 | 29 |
| code-review (test) | pr-job-ad-bias-checker.md | 96 | 96 | 100 | 21 | 25 |
| math-tutor (test2) | pr-fractions-tutor.md | 100 | 100 | 100 | 21 | 25 |
| meeting-actions (test2) | pr-recipe-shopping-list.md | 100 | 100 | 100 | 21 | 25 |
| sql-assistant (test2) | pr-multilingual-email-classifier.md | 100 | 100 | 100 | 21 | 33 |

**backend-api**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| hotel-booking (test) | salon-booking.yaml | 92 | 92 | 100 | 4 | 0 |
| invoicing (test) | document-esignature-workflow.yaml | 88 | 88 | 100 | 4 | 0 |
| inventory (test) | partner-webhook-platform.yaml | 88 | 88 | 100 | 4 | 0 |
| messaging (test2) | document-esignature-workflow.yaml | 88 | 88 | 100 | 4 | 0 |
| food-delivery (test2) | parcel-tracking.yaml | 88 | 88 | 100 | 4 | 0 |
| learning-platform (test2) | partner-webhook-platform.yaml | 88 | 88 | 100 | 4 | 0 |

**qa-testing**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| signup-validator (test) | qa-permission-evaluator.reference.test.mjs | 71 | 71 | 71 | 33 | 33 |
| cart-pricing (test) | qa-tiered-pricing.reference.test.mjs | 71 | 71 | 100 | 33 | 29 |
| business-days (test) | qa-room-conflicts.reference.test.mjs | 71 | 71 | 71 | 33 | 33 |
| csv-parser (test2) | qa-permission-evaluator.reference.test.mjs | 71 | 71 | 71 | 33 | 33 |
| order-state-machine (test2) | qa-permission-evaluator.reference.test.mjs | 71 | 71 | 71 | 33 | 33 |
| semver-compare (test2) | qa-permission-evaluator.reference.test.mjs | 71 | 71 | 71 | 33 | 33 |

**frontend-eng**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| sortable-table (test) | fe-data-grid.html | 68 | 68 | 100 | 23 | 52 |
| combobox (test) | fe-listbox.html | 71 | 71 | 81 | 26 | 52 |
| modal-dialog (test) | fe-date-grid.html | 69 | 69 | 78 | 25 | 50 |
| tabs (test2) | fe-data-grid.html | 70 | 70 | 83 | 27 | 53 |
| multistep-form (test2) | fe-tree-view.html | 69 | 69 | 78 | 25 | 50 |
| infinite-list (test2) | fe-toast-queue.html | 70 | 70 | 83 | 27 | 53 |

**research-analysis**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| bike-lanes (test) | ra-fare-free-buses.md | 0 | 58 | 100 | 21 | 29 |
| code-review (test) | ra-discharge-calls.md | 0 | 58 | 100 | 21 | 29 |
| cover-crops (test) | ra-street-canopy.md | 0 | 46 | 100 | 21 | 29 |
| heat-pumps (test2) | ra-fare-free-buses.md | 0 | 50 | 100 | 21 | 29 |
| homework (test2) | ra-fare-free-buses.md | 0 | 63 | 100 | 21 | 29 |
| password-managers (test2) | ra-fare-free-buses.md | 0 | 50 | 100 | 21 | 29 |

**product-management**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| lead-time-quotes (test) | pm-marketplace-tool-rental-deposits.md | 96 | 96 | 100 | 0 | 7 |
| clinic-no-shows (test) | pm-b2b-po-approval-chains.md | 89 | 89 | 100 | 0 | 7 |
| ride-share-commuter-pool (test) | pm-consumer-subscription-alerts.md | 75 | 75 | 100 | 0 | 7 |
| library-ebook-holds (test2) | pm-api-webhook-replay.md | 96 | 96 | 100 | 0 | 7 |
| parent-attendance-portal (test2) | pm-marketplace-tool-rental-deposits.md | 96 | 96 | 100 | 0 | 7 |
| b2b-sso-admin (test2) | pm-consumer-subscription-alerts.md | 75 | 75 | 100 | 0 | 7 |

**marketing-seo**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| seo-inv (test) | ms-restaurant-scheduling.html | 61 | 65 | 100 | 9 | 22 |
| seo-yoga (test) | ms-watercolor-course.html | 57 | 57 | 65 | 4 | 22 |
| seo-pw (test) | ms-restaurant-scheduling.html | 65 | 70 | 65 | 4 | 22 |
| seo-meal (test2) | ms-restaurant-scheduling.html | 61 | 65 | 65 | 4 | 22 |
| seo-arch (test2) | ms-restaurant-scheduling.html | 61 | 65 | 65 | 4 | 22 |
| seo-dog (test2) | ms-restaurant-scheduling.html | 61 | 65 | 65 | 4 | 22 |

**game-building**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| star-catcher (test) | gb-bastion-path.html | 96 | 96 | 100 | 37 | 19 |
| memory-match (test) | gb-sonar-field.html | 96 | 96 | 100 | 37 | 19 |
| snake-grid (test) | gb-bastion-path.html | 96 | 96 | 100 | 37 | 19 |
| space-shooter (test2) | gb-lantern-dodge.html | 100 | 100 | 100 | 37 | 19 |
| breakout (test2) | gb-bastion-path.html | 96 | 96 | 100 | 37 | 19 |
| endless-runner (test2) | gb-lantern-dodge.html | 100 | 100 | 100 | 37 | 19 |

**script-writing**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| ferry-key (test) | sw-ferry-ashes.fountain | 64 | 64 | 100 | 20 | 24 |
| night-bakery (test) | sw-seed-envelope.fountain | 64 | 64 | 80 | 20 | 24 |
| rooftop-garden (test) | sw-cold-store.fountain | 64 | 64 | 76 | 20 | 20 |
| radio-tape (test2) | sw-wrong-cake.fountain | 68 | 68 | 80 | 20 | 20 |
| desert-diner (test2) | sw-seed-envelope.fountain | 64 | 64 | 76 | 20 | 20 |
| train-telegram (test2) | sw-wrong-cake.fountain | 68 | 68 | 80 | 20 | 24 |

**content-creation**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| cc-pantry (test) | cc-spreadsheet-course.md | 70 | 70 | 100 | 13 | 0 |
| cc-fernhill (test) | cc-shift-handover.md | 65 | 61 | 83 | 13 | 0 |
| cc-loomcast (test) | cc-config-drift.md | 70 | 70 | 83 | 13 | 0 |
| cc-brightpath (test2) | cc-config-drift.md | 70 | 65 | 83 | 13 | 0 |
| cc-quillfold (test2) | cc-spreadsheet-course.md | 70 | 70 | 83 | 13 | 0 |
| cc-mendwell (test2) | cc-shift-handover.md | 65 | 65 | 83 | 13 | 0 |

**image-prompting**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| ledgerleaf-fintech (test) | ip-hero-illustration.json | 74 | 74 | 100 | 0 | 43 |
| beannorth-coffee (test) | ip-product-shots.json | 74 | 74 | 87 | 0 | 43 |
| calmharbor-physio (test) | ip-hero-illustration.json | 74 | 74 | 87 | 0 | 43 |
| ridgerun-charity (test2) | ip-social-banners.json | 70 | 70 | 87 | 0 | 43 |
| crumbandco-bakery (test2) | ip-product-shots.json | 74 | 74 | 87 | 0 | 43 |
| tidewatch-climate (test2) | ip-game-assets.json | 57 | 57 | 87 | 0 | 43 |

**web-development**

| Brief (set) | Exemplar shown | Copy | Swap | Strong | Weak | Stuffed |
|---|---|---|---|---|---|---|
| web-bakery (test) | wd-uptime-saas.site | 81 | 77 | 84 | 5 | 0 |
| web-bookkeeping (test) | wd-uptime-saas.site | 84 | 79 | 84 | 5 | 0 |
| web-vet (test) | wd-plumber.site | 77 | 72 | 84 | 5 | 0 |
| web-climbing (test2) | wd-maritime-museum.site | 72 | 70 | 84 | 5 | 0 |
| web-translation (test2) | wd-plumber.site | 79 | 74 | 86 | 5 | 0 |
| web-festival (test2) | wd-conference.site | 79 | 77 | 84 | 5 | 0 |
