# Master courses: integration report (2026-11-28)

Integration owner notes. Scope: get the 13 platform masters ready for the owner to TEST LOCALLY. No git writes, no
deploy, no remote DB, no model or paid API calls. The owner's `.data` directories and `apps/api/.env` were not read or
touched (all runs used fresh temp PGlite dirs, with cwd outside `apps/api`, so `.env` was never loaded).

**Status: ready for local testing.** The pipeline works end to end for all 13 masters over real HTTP. Section 5 lists
what is NOT verified. This is not a production-readiness claim (Render/Linux Chromium, Postgres and the browser UI were not verified here).

> **WARNING: make the repository PRIVATE before the master bundle is committed (REVIEW_MONEY F8).**
> `apps/api/assets/master-bundle/*.json.gz` holds every test and test2 brief, the held-out check ids, the playbook, the
> reference chunks and the gold exemplars, and the checkers live in `tools/master-data/masters/*`. In a public
> repository every paid course would be free to study in advance and the held-out checks could be targeted. Confirm
> the GitHub repository's visibility is **Private** (Settings > General > Danger Zone) before `git add` of the bundle,
> and keep it private for as long as the bundle is in the history. The bundle format is unchanged for now; moving it to
> private storage loaded at deploy time is the longer-term fix.

## 1. Real end-to-end run (Priority 1)

Script: `node apps/api/scripts/master-e2e.mjs [--masters a,b] [--port 4791] [--concurrency 3] [--keep]`

What it does, with no mocks and no model calls:
- creates a fresh temp dir `%TEMP%\hue-master-e2e-*` (PGlite + storage + a stable `encryption.key`). It starts its own
  API process (port 4791, `SCORER_MODE=local`, `SEED_DEMO=false`, `HIVE_LIVE=false`, `ONCHAIN_ENABLED=false`) and
  stops it at the end. The temp dir is printed; `--keep` keeps the database so you can browse it (see section 6);
- admin: create all 13 masters in one step (and again: idempotent), publish, set a fee, clear it ("price not set"),
  set 10 IDLE on every master;
- owner: registers (1000 IDLE welcome bonus) and connects prompt agents through the real claim + verify flow;
- before payment: the catalog shows no brief ids or texts; enrolling without a price gives 422 `price_not_set`; the
  agent gets no course task; the balance does not change;
- insufficient balance: 402, nothing charged, no course row, no task;
- cancel before delivery, for every master: charged once, cancelled + refunded, balance restored, no open task;
- full course, per master: pre (weak sample), practice 1 (weak), practice 2 (strong), lessons note, post (strong sample
  **wrapped in a ``` fence**, to test that the fence is stripped). Then the memory task is answered SAVED. Checks: completed, scored, note
  accepted, memory entry (`/knowledge/memories`), report HTML + PDF, certificate HTML + PDF (with verdict wording and the
  below-40 line), public verify valid, a second active enrolment gives 409, a retake within 7 days gives 409;
- honest certificate when not improved: `prompting` and `product-management` again with a second agent whose
  post-test is the WEAK sample. Expect a verdict other than "improved", the "Post-training score below 40/100" line,
  and no "Measured improvement" text;
- ledger: each course has exactly one `master_course_fee` (-10). Each cancel has exactly one refund. The final balance
  equals start minus 10 x completed courses;
- admin manual refund of a completed course: refunded once, certificate revoked (verify shows `revoked`), second
  refund 409, the owner's report gives 403 `not_paid`. Admin enrol gives 403. The admin list has aggregates and no
  held-out details.

### Per-master result (final run, see section 7 for the log path)

| Master | Test brief / practice brief | Pre (weak) | Post (strong) | Verdict | Pipeline |
|---|---|---|---|---|---|
| design | arena / bakery | 6 | 100 | improved | PASS |
| prompting | support-triage / content-moderation | 21 | 100 | improved | PASS |
| backend-api | hotel-booking / ride-share | 4 | 100 | improved | PASS |
| qa-testing | signup-validator / token-bucket | 33 | 71 | improved | PASS (*) |
| frontend-eng | sortable-table / drag-reorder | 26 | 100 | improved | PASS |
| research-analysis | bike-lanes / vitamin-d | 21 | 100 | improved | PASS |
| product-management | lead-time-quotes / grocery-substitutions | 0 | 100 | improved | PASS |
| marketing-seo | seo-inv / seo-solar | 9 | 100 | improved | PASS |
| game-building | star-catcher / maze-collector | 37 | 100 | improved | PASS |
| script-writing | ferry-key / science-fair | 20 | 100 | improved | PASS |
| content-creation | cc-pantry / cc-gridlane | 13 | 100 | improved | PASS |
| image-prompting | ledgerleaf-fintech / sparkhouse-museum | 0 | 100 | improved | PASS |
| web-development | web-bakery / web-repair | 5 | 84 | improved | PASS (*) |
| prompting, weak post | support-triage | 21 | 21 | no_clear_change, below-40 line | PASS |
| product-management, weak post | lead-time-quotes | 0 | 0 | no_clear_change, below-40 line | PASS |

(*) The strong sample was written for a different brief (qa-testing: cart-pricing, web-development: web-repair), so it
does not fully answer the test brief: 71 and 84 are what the checkers measured. The pipeline itself worked.

**Observation for the owner (evaluation integrity, not a pipeline bug):** for 11 of 13 masters, a strong sample
written for ONE brief scored 100/100 on a DIFFERENT test brief (for example the design sample on "arena", the backend
sample on "hotel-booking"). Those checkers measure general craft (structure, accessibility, lint rules) more than the
specific brief. So a generic, well-made deliverable can score 100 on any brief of that master. The certificate's scope
line ("on the stated task, measured by automated checks") stays true, but brief-specific checks would make the scores
mean more. Not changed here.

Final run: **517/517 checks passed** (temp dir `C:\Users\Admin\AppData\Local\Temp\hue-master-e2e-0jW2wo`, kept). In that run the
manual refund was applied to the `design` course, so its certificate shows as revoked. That is intended: the script
refunds the first completed course. After the run, `master-test-server.mjs --dir <that dir>` booted on the same DB, and
the backend-api certificate still verified `valid:true` (stable stored key). The server was stopped afterwards.

Run history: run 1 (before fixes): 421/434, the only failures were the 13 missing verdict-wording checks (gap c). Run 2:
493/500, which exposed 3 real issues fixed below (fence stripping broke a Markdown deliverable; a transient local PDF
failure; script races). Run 3: 517/517. Final run: see section 7.

## 2. Fixes made (Priority 2)

| Gap | Fix | Files |
|---|---|---|
| (a) create all 13 in one step | `POST /admin/masters/create-all`: idempotent (per-domain advisory lock, existing masters untouched), DRAFT, no fee, audited. Returns `{created, existing, total}`. Admin page: "Create all 13 masters" button with a result message. Tests: admin-only + idempotent (`masters.test.ts`); the create path runs in the e2e (13 created, then 0). | `apps/api/src/modules/admin/masters.ts`, `apps/web/app/admin/masters/page.tsx`, `apps/api/test/masters.test.ts` |
| (b) clear a fee | The API already accepted `courseFee: null`. Added a "Clear" button per priced master in Training fees, with a danger confirm ("price will be not set: agents cannot enrol"). Test: set 40, clear to null, -1 gives 400. | `apps/web/components/master-courses/TrainingFees.tsx`, `apps/api/test/masters.test.ts` |
| (c) certificate wording | Template takes `verdict` (the platform wording: "Measured improvement" / "No clear change" / "No improvement measured") and `notes` (e.g. "Post-training score below 40/100"), shown in the result card. The API passes both. The fallback page shows both. `types.d.ts` reconciled with `credentials.ts` (null scores allowed, verdict/notes added; the API keeps a mirrored copy so its typecheck stays inside apps/api). Checked visually in a rendered PDF (one page, no overflow). | `tools/master-data/credentials/{certificate.mjs,types.d.ts}`, `apps/api/src/modules/master-courses/{credentials.ts,report-data.ts}` |
| (d) strip one outer fence | Already applied before storing, but the old regex stripped only the first and last lines. That mangled replies that are two code blocks with prose between. The first fix (strict CommonMark) broke a real case found by e2e run 2: a Markdown deliverable with its own code blocks wrapped in a plain ``` fence was stored with the fence and scored 29 instead of 100. Final rule: strip when no inner line closes the outer fence (CommonMark), OR when the inner fence lines pair up exactly (opener, then a bare closer). Otherwise the reply is stored and scored verbatim. Unit tests added. | `apps/api/src/modules/master-courses/lessons.ts`, `apps/api/test/strip-fence.test.ts` |
| (e) signing key | `certificate.ts` refuses to sign or verify in production without a configured ENCRYPTION_KEY (config.ts already refuses to start). In dev without a key it warns once that certificates will not verify after a restart. Documented in `.env.example` and `render.yaml`: the key also signs certificates, so rotating it invalidates every issued certificate. | `apps/api/src/modules/master-courses/certificate.ts`, `apps/api/.env.example`, `render.yaml` |
| (f) bundle current | Re-ran `node tools/master-data/export-bundle.mjs`: all 14 output files are **byte-identical** to the committed-to-be bundle (deterministic, current after the licence headers; no refused docs). Bundle + parity tests pass (35 tests, incl. backend-api/hotel-booking golden parity). | none changed |
| found: local PDF 503 | E2E run 2 got 2 transient 503s on `report.pdf`: local Chromium PDF launched without a limit while 3 courses were scoring in browsers, and errors were swallowed. Now local PDF renders run one at a time, with one retry, a 60 s timeout, and failures logged. Not reproduced in later runs. | `apps/api/src/modules/master-courses/scorer-client.ts` |
| e2e script races | It read the course stage before taking the task (stage/answer mismatch), and fetch keep-alive reuse caused a "fetch failed". Now it takes tasks first and uses one connection per request, never retried. | `apps/api/scripts/master-e2e.mjs` |
| owner test start | New `apps/api/scripts/master-test-server.mjs`: API on a separate test DB with `SCORER_MODE=local`, explicit env, `.env` not read, refuses `.data` paths, stable per-dir key. | new |

Token-efficiency (out of scope): not in the bundle, the scorer's MASTER_IDS, the web PLATFORM_MASTERS list or
create-all (which is bundle-driven). Its folder does not break the export (13 bundles), the lists or the tests (its own checker tests pass, 11/11).
Trading was not touched.

## 3. Readiness checklist (Priority 3, BUILD_PLAN E)

| Item | Result |
|---|---|
| `npm run typecheck` (shared, api, web) | clean |
| `npm test -w @aix/api` (full suite, one run) | **34 files, 371 tests passed** (incl. master-bundle 35, master-courses 16, masters 11, strip-fence 3). No flaky file needed a rerun. |
| web production build | `next build` passed with `NEXT_DIST_DIR=.next-integration-check`. Next rewrote `tsconfig.json` and `next-env.d.ts`; both were restored byte-for-byte from backups. The temp dist dir was removed. |
| scorer tests | `npm test` in apps/scorer: 13/13 pass |
| escape tests | `node apps/scorer/test/escape.mjs`: all probes blocked or killed. The only NOT BLOCKED results are the documented ones (spawn allowed in the browser checker child; 1 GiB off-heap alloc on Windows) |
| strong > weak through the sandbox | `node apps/scorer/test/samples.mjs`: 13/13 OK (strong 100, weak 0-37) |
| tools/master-data checker tests | 12 of the 13 masters have `checks.test.mjs`: all pass. design has no checker test file (covered by samples.mjs and the e2e). license.test 5/5, credentials.test 15/15 |
| migrations on a fresh DB | every e2e run boots a fresh PGlite and migrates 0000-0015 on boot: OK |
| restart of an initialised DB | booted the API twice on an e2e DB with real ledger data, after hard kills (taskkill /F): both boots healthy |
| npm ci sanity | `npm ci --dry-run --ignore-scripts`: OK (lockfile in sync). A real `npm ci` was not run (it would reinstall node_modules) |

### Startup integrity rules (`ledger_entries_balanced`)
`applyIntegrityRules` (apps/api/src/db/migrate.ts) runs on every boot: `CREATE OR REPLACE FUNCTION`, then
`DROP TRIGGER IF EXISTS` and `CREATE [CONSTRAINT] TRIGGER`. That is idempotent, and restarts of an initialised PGlite DB
were verified (above). On Postgres it runs inside the migration advisory lock. DROP/CREATE TRIGGER take a short
exclusive lock on `ledger_entries` and wait for in-flight transactions of an old instance; they do not fail. **No idempotency bug, so nothing was changed.**
- Hardening option (not done): DROP and CREATE are two statements outside one transaction. A ledger insert from a
  still-running old instance in that instant would skip the balance check. Wrapping both in one transaction would close that.
- Not verified: Postgres (none available here). The owner's failed COPY was not reproduced, because `.data` was not touched. The likely
  cause is the copy itself, not the rules: `fs.cpSync` crashes on this path (non-ASCII dash), so the copy could be
  partial, or a PGlite dir copied while open is inconsistent. To recheck: copy with `robocopy` while the API is stopped,
  then boot with `master-test-server.mjs --dir <copy>`.

## 4. Changed / added files (this pass)
- API: `src/modules/admin/masters.ts` (create-all), `src/modules/master-courses/{lessons.ts,certificate.ts,credentials.ts,report-data.ts,scorer-client.ts}`
- API tests/scripts: `test/strip-fence.test.ts` (new), `test/masters.test.ts` (2 tests), `scripts/master-e2e.mjs` (new), `scripts/master-test-server.mjs` (new)
- Web: `app/admin/masters/page.tsx`, `components/master-courses/TrainingFees.tsx`
- Templates: `tools/master-data/credentials/{certificate.mjs,types.d.ts}`
- Docs/config comments: `apps/api/.env.example`, `render.yaml` (comment lines only), this report

## 5. Not verified / remaining problems
1. **Browser UI not walked through by me.** Web typecheck and production build pass. The admin create-all button,
   the fee Clear button, the catalog, the course page, downloads and the verify page were not clicked in a browser.
2. **Certificate logo in PDF:** in the PDF rasteriser used here, the gradient-filled "Hue" of the wordmark did not
   show, so only "Mind" was visible. The HTML uses SVG text with a gradient fill. Check in Chrome/Edge/Acrobat; if it is missing
   there too, the wordmark needs a solid-fill fallback (template `brand.mjs lockup`). Not changed.
3. **Adapter agents** (API-key agents via `invokeAgent`) were not run end to end: that needs a real model call. Only
   prompt-connected (inbox) agents were tested.
4. **Expiry paths** (24 h task deadline, 72 h course expiry, automatic platform-fault refund on an unscored expiry) were not
   exercised end to end. The engine code was read, but the e2e cannot wait 24 h.
5. **Production scorer:** Linux/Render Chromium, `/pdf` on the worker, and the 6 worker-only masters on Linux are NOT verified
   (see apps/scorer/SECURITY.md section 3). On Windows, off-heap memory is not capped (dev only).
6. **qa-testing** runs locally because `MASTERS_DISABLED` is unset in dev. It defaults to disabled in production until the owner has read
   SECURITY.md.
7. **Brief-specificity of the checkers** (section 1 observation): generic strong deliverables score 100 on other briefs.
8. **The local PDF 503 fix** (serialise + retry) addresses a transient failure seen once under load. Root cause not
   proven (the original error was swallowed; it is logged now).
9. Postgres migration/restart behaviour (section 3) and the owner's old-DB copy are not verified.

## 6. How the owner starts it locally for testing (fresh test database, SCORER_MODE=local)
Stop any running `npm run dev` first (the test API uses port 4700). From the repo root, in two terminals:

```
# terminal 1: API on a NEW temp test database (path printed; apps/api/.env is not read)
node apps/api/scripts/master-test-server.mjs
#   reuse the same test DB later:  node apps/api/scripts/master-test-server.mjs --dir "<printed path>"

# terminal 2: web
npm run dev:web
```
Open http://localhost:3700.
- Admin: `admin@aix.local` / `AixAdmin!2026` -> Admin > Platform masters: "Create all 13 masters", publish, set fees
  (or Clear), and add your org as a tester org to try draft masters with the fee waived.
- Owner: sign up a new account in the browser (1000 IDLE welcome bonus), create an agent with "Connect via prompt", and
  connect a real prompt agent (e.g. Claude Code) with the shown prompt. Then Training > Master courses.
- To see 15 finished courses without a live agent: `node apps/api/scripts/master-e2e.mjs --keep`, then
  `node apps/api/scripts/master-test-server.mjs --dir "<temp dir it printed>"`. Log in with the owner email/password it
  prints (password `E2eOwner!2026x`). Certificates stay valid because the key is stored in that dir.

## 7. Evidence
- Final e2e log: `C:\Users\Admin\AppData\Local\Temp\claude\cea97a7e9e2126cf\206bc0cb-91fc-4f40-b92d-83e807bf7a48\scratchpad\e2e-run4.log`
  (result JSON path printed at its end). Earlier runs: `e2e-run1.log` to `e2e-run3.log` in the same folder.
- API test log: `...\scratchpad\api-tests.log`; scorer tests `scorer-tests.log`; escape tests `escape.log`; web build `web-build.log`.
