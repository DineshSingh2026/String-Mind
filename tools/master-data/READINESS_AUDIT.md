# Master readiness audit (2026-11-28)

No model pilots, no git commands, nothing under `apps/` touched. Nothing was deleted. Project changes are the fixes listed below plus this file; all other audit output went to temp folders.

## Per-master results

All 13 masters:
- Config is valid: unique brief ids, at least 9 briefs split 3 test / 3 test2 / 3+ practice, and every brief has a title, text and focus.
- Taught and held-out ids and groups match what the checker actually emits.
- `score-one.mjs` on the strong sample exits 0 (design used `bench/out/arena/trained.html`).
- The pack has one 00 playbook and exactly one opus-pitfalls doc, `_index.json` matches the files, and `_pack.v1` exists with no empty files.
- Trained prompts build for all 129 briefs, each with the full pitfalls doc pinned and at least 3 retrieved references. In the "Gold" column, a count means the whole exemplar file is in the prompt.

"Strong/weak" is the checker score in % on `samples/strong.*` and `samples/weak.*`.

| Master | Briefs (test/test2/practice) | Strong/weak | checks.test | Pack docs (max chars) / v1 files | Exemplars + meta | Leakage | Trained prompt chars (min-max) | Gold |
|---|---|---|---|---|---|---|---|---|
| design | 9 (3/3/3) | 100/56 (bench arena trained/raw) | none (checker runs OK) | 25 (190179 *) / 26 | 6 | clean | 70043-77074 | 9/9 |
| prompting | 11 (3/3/5) | 100/21 | 5/5 | 18 (188220) / 16 | 6 | clean | 58536-60468 | 11/11 |
| backend-api | 10 (3/3/4) | 100/4 | 4/4 | 19 (190236 *) / 16 | 6 | clean | 80529-81323 | 10/10 |
| qa-testing | 9 (3/3/3) | 100/33 | 15/15 | 13 (189545) / 11 | 6 ref + 6 subject + 6 mutants | clean | 57619-60117 | 9/9 |
| frontend-eng | 10 (3/3/4) | 100/26 | 3/3 | 22 (190009 *) / 20 | 6 | clean | 60911-65333 | 10/10 |
| research-analysis | 9 (3/3/3) | 100/21 | 10/10 | 11 (189833) / 8 | 6 | clean | 55893-57148 | 9/9 |
| product-management | 10 (3/3/4) | 100/0 | 10/10 | 18 (189805) / 15 | 6 | clean | 58476-60516 | 10/10 |
| marketing-seo | 12 (3/3/6) | 100/9 | 5/5 | 15 (189893) / 12 | 6 | FIXED (1 hit) | 63666-65882 | 12/12 |
| game-building | 10 (3/3/4) | 100/41 | 2/2 | 18 (190093 *) / 16 | 6 | clean | 61921-64397 | 10/10 |
| script-writing | 10 (3/3/4) | 100/20 | 8/8 | 8 (29816) / 6 | 6 | clean | 46864-51733 | 10/10 |
| content-creation | 10 (3/3/4) | 100/13 | 5/5 | 15 (128129) / 13 | 6 | clean | 52734-55124 | 10/10 |
| image-prompting | 10 (3/3/4) | 100/0 | 5/5 | 8 (83232) / 8 | 6 | clean | 54608-57086 | 10/10 |
| web-development | 9 (3/3/3) | 100/5 | 9/9 (146 s) | 23 (189444) / 21 | PENDING | pack docs clean; exemplars pending | 51119-52002 (no gold yet) | pending |

`*` marks a doc over 190000 chars (see issue 1). frontend-eng also emits per-brief `int:*` checks that are not in `checks.taught/heldOut`. The config notes that this is by design.

**Leakage method:** each brief's project name, plus multi-word brief titles (except the "Research brief: ..." and "...: content pack" forms), searched in that master's exemplar folder and in its pack's playbook and opus docs. The final pass ignored case. Third-party source docs in the packs were not searched, and the method cannot detect a paraphrased scenario.

**Extra QA check:** each of the 6 exemplar reference tests passes against its own subject in a temp folder (161/161). Mutant kill rates were not re-measured.

## Tests (`node --test`, run per file)

| File | Result |
|---|---|
| 12 `masters/*/checks.test.mjs` (one at a time) | 81/81 pass |
| `license.test.mjs` | 5/5 |
| `pilot/test/report.test.mjs` | 13/13 |
| `pilot/test/usage.test.mjs` | 9/9 |
| `prepost/test/prepost.test.mjs` | 10/10 |

Total: 118/118 pass, 0 skipped. The last four files (37 tests) were run again after the edits below.

A bare recursive `node --test` was deliberately not run. It could pick up browser-extension test files under `ingest/staging/design/work` and staging or exemplar QA tests that need a `subject.mjs` beside them. `masters/qa-testing/fixtures/_reference/*` was not run directly.

## Fixed

1. **Brand leak in marketing-seo.** The opus recipes used `Ledgerly`, the product name in brief `seo-inv` (a brief in this master's config), as a worked title and JSON-LD example. It is now `Tallybee`, which has the same length, so the stated character counts still hold. Files changed:
   - `knowledge-library/_opus/marketing-seo/recipes.md`
   - `tools/master-data/packs/marketing-seo.extra/recipes.md`
   - `knowledge-library/marketing-seo/_pack/13-opus-recipes.md` (edited in place, pack not rebuilt)
   - `tools/master-data/ingest/staging/marketing-seo/bundle-ref.txt` and `ref/recipes.md` (so a re-ingest does not bring the leak back)

   Any earlier `seo-inv` run built from this pack saw the old text.
2. **Master lists.** `MASTERS` in `pilot/lib/common.mjs` and `pilot/report-master.mjs` now lists all 13.
3. **Scorer options.** `pilot/lib/opts.mjs` now passes the brief id to content-creation, script-writing and image-prompting (`{brief}`) and to web-development (`{briefId}`).

**Smoke tests after the fixes** (temp output only):
- `make-prompts --master all` wrote 117 prompts for 13 masters.
- `score-all --master all` ran with no deliverables present.
- `report-master --master game-building` produced a PDF with no result data. Its content was not reviewed, and no other new master's report was generated.

## Not fixed

1. **Pack doc size.** 7 docs are slightly over 190000 chars: backend-api 08 (190208), 12 (190236) and 14 (190082); design 03 (190179) and 14 (190081); frontend-eng 13 (190009); game-building 11 (190093). `build-pack.mjs` caps the body at 190000 and adds the header on top. Its comment says the platform allows 200K. A strict limit needs a change to the shared builder and a rebuild.
2. **web-development exemplars** are still being written elsewhere, so the count is pending. Its trained prompts have no gold example yet. Rerun the prompt-build and leakage checks when they arrive. The audit did not modify its folders.
3. **`pilot/economics-report.mjs`** still hard-codes the original 7 masters plus design. Extending it is not a one-line change: it reads `pilot/out/<m>/results.json` unconditionally, takes design from bench data, and has a name map and prose tied to the measured masters. Extend it once the newer masters have pilot data.
4. **design is missing contract files:** `checks.test.mjs`, `samples/` and `README.md` under `masters/design`. The bench pages used instead score 100 and 56; the contract targets 50 or lower for a weak sample (these pages were not written to be weak samples).
5. **design opus data** has no `critiques.md` (there is `critiques.merged-into-recipes.txt`), but `critiques.md.meta.json` is still there as an orphan.
6. **Leftover files:** `ingest/staging/design/work` (83 MB) contains Chrome profile data, including browser extensions and their test files. Make sure it is never committed. It was not deleted.
7. **Gold-example variety:** across all its briefs, marketing-seo picks only 2 of its 6 exemplars. The others pick 4 to 6.
8. **qa-testing gold example** includes only the reference test file, not the subject module that it imports.
9. **frontend-eng interactions:** its README says only the table and modal briefs were exercised against real implementations. The other 8 may need selector fixes after a first pilot.
10. **image-prompting strong sample** scores 100 with no brief and 96 with `ledgerleaf-fintech`, because it has no `brief_id`. This is expected checker behaviour, but pilots now pass the brief id.
