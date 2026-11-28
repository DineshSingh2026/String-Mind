# Hue Mind master courses: ready for testing?

Final readiness check, run on 28-29 Nov 2026 on Windows 11 with Node 24.14.1 and local Chrome. Branch `hue-rebuild`, with uncommitted changes. Nothing was committed or deployed. No model agent was called.

## Verdict

- **Ready for the owner's local test: YES, with caveats.** Every automated check passes. The full 13-master end-to-end run passed. A real Chrome went through the main admin and owner screens. The caveats are listed below.
- **Ready to go live: NO, not yet.** The production scorer on Linux/Render, Postgres migrations 0014/0015 and real model agents are not verified. Several masters must stay off (see the table). Repository hygiene must be done first: there are Chrome profiles in the untracked tree. See "Before going live".

## Per-master table

"e2e" = `master-e2e.mjs` on a fresh database (29 Nov run, 553/553 checks). "Safe to certify" means it is reasonable to issue paid certificates for this master in production once the prerequisites are met.

| Master | e2e | Safe to certify | Why |
|---|---|---|---|
| Prompting | PASS (post 79, improved) | **Yes**, after the owner's real-agent test | Text master, scored on the API host in the sandbox (tested on Linux Node 22 per SECURITY.md). Copy and off-brief gated to 0 in the spot-check. Honest work scored 75-79. |
| Backend & API | PASS (83, improved) | **Yes**, after the owner's test | Same as prompting. Honest work scored 83-92. Spectral `$ref` escapes are blocked. |
| Product Management | PASS (82, improved) | **Yes, with caveat** | Honest work scored 79-82. Known gap: original off-brief work with brief sentences sprinkled through it can pass the on-brief gate on some briefs (FAIRNESS_FIX). |
| Research & Analysis | PASS (88, improved) | **Yes**, after the owner's test | Text master. A packet or brief mismatch scores 0. |
| Content Creation | PASS (copy gated to 0, as designed) | **With caveat** | Text master and sandbox are fine, but there is **no honest model-written data**: the e2e only proves that copies are gated. The owner's test is the first check that honest work is not wrongly gated. |
| Script Writing | PASS (copy gated to 0) | **With caveat** | Same as content creation. |
| Image Prompting | PASS (copy gated to 0) | **With caveat** | Same as content creation. |
| UI/UX Design | PASS (copy gated to 0) | **With caveat**: not until hue-scorer is verified on Render | Browser master: production scores it only on the hue-scorer worker, whose Chromium on Linux is unverified. No honest model data. It has no `checks.test.mjs` (covered by `test:samples` and the e2e only). Relevance is term-based only. |
| Frontend Engineering | PASS (97, improved) | **With caveat**: not until hue-scorer is verified | Browser master; Linux Chromium and memory under 358 MB are unverified. |
| Marketing & SEO | PASS (100, improved) | **With caveat**: not until hue-scorer is verified | Browser master. |
| Web Development | PASS (copy gated to 0) | **With caveat**: not until hue-scorer is verified | Browser master, the heaviest one (memory unverified on a 512 MB worker). No honest model data. |
| Game Building | PASS (copy gated to 0) | **No** | SECURITY.md: the game state and score are reported by the page itself and can be forged by a page written to cheat. "Do not back certificates with game-building." It is **not** disabled by default in production, so keep it unpublished or add it to `MASTERS_DISABLED`. |
| QA & Testing | PASS (100, improved) | **No** | SECURITY.md finding 8, not fixed: a test file can detect mutants without testing behaviour. Always off in production unless `QA_ENABLED=true`. Keep it off. |

## Test results (exact)

| # | Check | Result |
|---|---|---|
| 1 | Typecheck `@aix/shared`, `@aix/api`, `@aix/web` (`tsc --noEmit`) | All 3 exit 0. |
| 2 | Full API suite in one run (`npx vitest run` in apps/api) | 37/38 files and 413/414 tests passed in 984 s. 1 failure: `owner-controls.test.ts > activity log > merges audit rows and agent events, paginates, and is org-scoped`, "Test timed out in 60000ms" (it ran 650 s). **Rerun of that file alone: 8/8 pass in 3.8 s.** Cause: machine load. 38 files ran in parallel on PGlite's pure-JS bigint fallback, while about 165 unrelated node processes were also running (see open issue 6). It is not a code defect. The updated `hue-evaluation.test.ts` (auto-evaluation off by default) passed. |
| 3a | Scorer suite (`npm test` in apps/scorer: client, gates, hardening, pdf, server) | **49/49 pass**, 66 s. |
| 3b | Scorer escape probes (`npm run test:escape`) | Exit 0. 153 probes BLOCKED. 3 NOT BLOCKED, all expected and documented in SECURITY.md: `child_process.spawn node` in the trusted checker child, and 1 GiB off-heap `Buffer.alloc` twice (not capped on Windows; the Linux watchdog caps it). |
| 4a | `credentials/credentials.test.mjs` | 15/15 pass. |
| 4b | `license.test.mjs` | 5/5 pass. |
| 4c | `masters/<id>/checks.test.mjs`, one at a time | backend-api 4/4, content-creation 5/5, image-prompting 5/5, product-management 10/10, prompting 5/5, research-analysis 10/10, script-writing 8/8, marketing-seo 5/5, qa-testing 15/15, frontend-eng 3/3, web-development 9/9, game-building 2/2. Also token-efficiency 11/11, which is not one of the 13. **design has no checks.test.mjs.** |
| 4d | `npm run test:samples` (apps/scorer): strong vs weak sample through the sandbox, checker only | All 13 OK: strong 100 each, weak 0-37. |
| 5 | Export-bundle determinism and parity | `export-bundle.mjs` was run twice, plus `--parity-fixture`. All 14 bundle files and the parity fixture are byte-identical (sha256) to the existing on-disk versions (untracked in git) and to each other. `master-bundle.test.ts` 35/35, `master-gates-leak.test.ts` 2/2. |
| 6 | Web production build (`NEXT_DIST_DIR=.next-verify-build npx next build`) | Exit 0 in 111 s, no warnings or errors. `tsconfig.json` and `next-env.d.ts` were restored and verified byte-for-byte (sha256). The temporary dist folder was removed. |
| 7 | `node apps/api/scripts/master-e2e.mjs --keep`: 13 masters plus 2 weak-post runs, fresh temporary database | **553/553 checks passed** in about 5 min (concurrency 3). All 15 courses completed and their lessons were accepted. Honest pilot outputs (7 masters) went from pre 0 to post: prompting 79, backend-api 83, qa-testing 100, frontend-eng 97, research-analysis 88, product-management 82, marketing-seo 100, all "improved", with no gate firing. The 6 masters without honest data submit the shipped strong sample, which is correctly gated as a copy (post 0). Also passed: cancel before delivery with refund for all 13, admin refund, certificate revoked, second refund refused (409), ledger totals. Database kept at `%TEMP%\hue-master-e2e-V2iHIo` (owner `owner-d5b00cd7@e2e.local` / `E2eOwner!2026x`). |
| 8 | Guide start commands plus a real-browser smoke (scripted Chrome via playwright-core) | 3700 was busy (another web dev server, not mine), so I used the guide's commands on **4795/3795** with a separate build folder; this alternative is now in the guide. On a fresh database (`%USERPROFILE%\hue-masters-verify`), all passed: admin login in the browser; **Create all 13 masters** (the button disappears); **publish from the drawer** (the confirm button is on top of the drawer, so the old REVIEW_UI B1 blocker is fixed; the state becomes live); fee 10 IDLE via Save then **Change fee** (the API shows fee 10, live); owner sign-up in the browser with 1000 IDLE; a new agent stores `autoEvaluate:false`, and after connect only the `memory_sync` task appears (no Hue Evaluation task); the catalog shows the master and the fee; **Enrol an agent, Pay, Confirm and pay** took exactly 10 IDLE (1000 to 990) and the course page shows "Waiting for Smoke Agent to submit the pre-test". On the e2e database: owner login; **Report PDF** (334 KB) and **Certificate PDF** (969 KB) both download as real PDFs (`%PDF-`); the signed-out verify page says **Verified certificate**; a made-up code says **No certificate found**; the refunded certificate says **Certificate revoked**. Not checked by eye: the PDFs in Chrome's PDF viewer (no PDF rasteriser here). The code now draws "Hue" in solid colours for PDFium. |
| 9 | Adversarial spot-check through `scoreSubmission` with `NODE_ENV=production` and no `SCORER_URL`/`SCORER_MODE` (the real production path for server-safe masters: sandbox child plus gates) | 9/9 as expected. **Exemplar copy:** prompting 0 (checker 100), product-management 0 (checker 88/100), backend-api 0 (checker 94/75); `gate-original` and `gate-on-brief` fail. **Shipped strong sample on another test brief:** 0 in all 3 (checker 100); the same two gates fail. **Honest pilot output on its own test brief** (not the ones the e2e uses): prompting/code-review **75**, product-management/clinic-no-shows **79**, backend-api/inventory **92**; all gates pass. Browser masters cannot take this path here (production sends them to the hue-scorer worker); the e2e covers their gating in local mode. |

Logs and scripts are in the session scratchpad (`api-tests.clean.log`, `web-build.log`, `e2e-final.log`, `spot/`, `smoke/` with screenshots, `smoke-result.json`, `cert-result.json`).

## Open issues (found in this run, not fixed)

1. **Out-of-date "runs automatically" text** now that auto-evaluation is off by default: `app/(site)/register/page.tsx` ("land on your dashboard while the Hue Evaluation runs"), `app/app/agents/new/page.tsx:131` ("Then Hue Evaluation runs"), `app/app/agents/page.tsx:101`, `app/app/evaluation/trainer/page.tsx:40`, `app/app/training/teach/page.tsx:60,150`. These are product copy changes, so they are left to the owner.
2. **Agents that existed before the change show the wrong state.** `agentAutoEnabled` (`engine/pro-exam/auto.ts:38`) treats a missing `autoEvaluate` as **ON**. But the agent view (`agents/routes.ts:72`) merges `DEFAULT_PERMISSIONS` first, so for those agents the page shows the toggle **OFF** while auto-evaluation still runs. Also, `agents/routes.ts:375` (the public-profile toggle) writes the merged defaults, which silently switches auto-evaluation off for such an agent. The schema comment "absent = true" (`agents/service.ts:40`) is now misleading. This needs an owner decision: either treat a missing value as off (a behaviour change for existing production agents), or write `autoEvaluate:true` for existing agents in a migration.
3. **design has no `checks.test.mjs`**, unlike the other 12.
4. **The API suite is load-sensitive.** One test timed out in the parallel run and passes alone. Run the suite on a quiet machine, or with fewer workers.
5. **The fairness gates have known gaps** (FAIRNESS_FIX "What can still be cheated"): off-brief original work with brief terms sprinkled through it (design, product-management, game-building), heavy paraphrase, and a deliberately weak pre-test that inflates the gain.
6. **This PC is heavily loaded by processes I did not start.** About 33 copies of the `npm run dev` / `dev:api` process tree have been started about every 5-10 minutes since 28 Nov 20:42 (none listening on 4700). There are also a web dev server on 3700, a `next start -p 3800` and a `hive-runner.mjs`. I left them running. Stop them before testing: they caused the timeout above and can stall scoring.
7. **`playwright-core` is not installed at the repository root** although `package-lock.json` lists it. Locally the checkers use per-master `node_modules`. A clean `npm ci` on Render installs it from the lockfile, but that is unverified.

## Not verified

- **Linux / Render:** hue-scorer Chromium (`/health` reporting `chromium: true`), `/pdf` on the worker, the 6 worker-only masters, and memory under the 358 MB cap. The `timeout -s KILL` wrapper and the leftover cleanup are also untested on Render.
- **Postgres:** migrations 0014/0015 and restart behaviour were tested on PGlite only.
- **Real model agents:** every course answer in this run was a replayed file. Prompt agents (e.g. Claude Code) and API-key adapter agents were not run.
- **Expiry and edge paths:** the 24 h task and 72 h course expiry, and the automatic platform-fault refund.
- **Other:** the PDFs viewed in Chrome/Edge's PDF viewer, phones, other browsers, many users at once, and real-money or on-chain payment.

## Exact start commands (owner's local test, Windows PowerShell, from the project folder)

    # check that nothing listens (must print nothing); stop your own npm run dev first
    Get-NetTCPConnection -LocalPort 3700,4700 -State Listen -ErrorAction SilentlyContinue

    # Terminal 1: test API (fresh or reused test database; apps/api/.env is not read)
    node apps/api/scripts/master-test-server.mjs --dir "$env:USERPROFILE\hue-masters-test" --web http://localhost:3700

    # Terminal 2: website
    npm run dev:web

    # open http://localhost:3700   admin: admin@aix.local / AixAdmin!2026   owner: register a new account

If 3700/4700 are busy (verified in this run on 3795/4795):

    node apps/api/scripts/master-test-server.mjs --dir "$env:USERPROFILE\hue-masters-test" --web http://localhost:3795 --port 4795
    cd apps/web
    $env:AIX_API_URL = 'http://127.0.0.1:4795'; $env:NEXT_PUBLIC_WS_URL = 'ws://localhost:4795/ws'; $env:NEXT_DIST_DIR = '.next-test'
    npx next dev -p 3795

(Next.js then adds `.next-test/types/**/*.ts` to `apps/web/tsconfig.json`. Undo that line before committing.)

To browse 15 finished courses without an agent: `node apps/api/scripts/master-test-server.mjs --dir "$env:TEMP\hue-master-e2e-V2iHIo"` (or a new `node apps/api/scripts/master-e2e.mjs --keep`), then log in with the owner it printed.

## Before going live

Do these in order. Each one is a hard prerequisite unless it says "risk".

**Repository and files**
1. **Make the GitHub repository Private before committing anything from this work.** The bundle (`apps/api/assets/master-bundle/*.json.gz`), `tools/master-data/masters/*` (samples, briefs, checkers, the hidden gate terms in `master.config.json`), the pilot outputs and the review fixtures contain tests and answer examples. A public repository makes the scores meaningless.
2. **Never commit these untracked paths.** `.gitignore` does **not** cover them. Add ignore rules first, then check `git status`:
   - `tools/master-data/ingest/staging/design/chrome-prof/` (155 files, 6.7 MB) and `tools/master-data/ingest/staging/design/work/chrome-prof/` (part of the 83 MB, about 3,200 files, in `design/work`). These are **Chrome browser profiles**: Cookies, "Account Web Data", Crashpad and installed extensions. They may hold personal session data. Delete them, or move them outside the repository.
   - `tools/master-data/ingest/staging/*/work/` in general (scratch output of the ingest step).
   - `tools/master-data/bench/blind-key*.json` (answer keys of the blind reviews), and decide about the rest of `bench/` (its `node_modules` is already ignored).
   - Owner-specific or bulky research output: `tools/master-data/pilot/out*`, `prepost/runs/`, and `trading/` (on hold). Commit them only if wanted, and only to the private repository.
   - Must be committed for production to work: `apps/scorer/`, `apps/api/assets/master-bundle/`, `apps/api/drizzle/0014_*`, `0015_*` and `meta/0014-0015` snapshots, `apps/api/src/modules/master-courses/`, `apps/api/src/modules/admin/master*.ts`, `tools/master-data/masters/*/` (checkers and configs, without `node_modules`), `tools/master-data/package.json`, the root `package.json` and `package-lock.json`, and the new web folders.
3. Revert any `tsconfig.json` include line that Next.js added for a temporary dist folder.
4. Run `git status --untracked-files=all` and read the full list before `git add`. Never use `git add -A` on this tree.

**Secrets and environment (Render)**
5. `ENCRYPTION_KEY` on the API: keep the existing production value. It now also signs certificates, and rotating it invalidates every certificate.
6. `SCORER_SECRET`: a new random value of 32+ characters (`openssl rand -hex 32`), **identical** on `stringmind-api` and `hue-scorer`. Never in git.
7. `SCORER_URL` on the API comes from `render.yaml` (`fromService hue-scorer hostport`). Never set `SCORER_MODE=local` in production; it is ignored there anyway.
8. `MASTERS_DISABLED`: at least `qa-testing` (already in render.yaml). **Add `game-building`** unless the owner accepts forgeable game scores. Do not set `QA_ENABLED`.
9. `NODE_VERSION=24` on hue-scorer (QA coverage needs it; already in render.yaml). The API stays on Node 22 (the sandbox was tested on Linux Node 22).
10. Check that `apps/api/.env.example` and `render.yaml` contain no real values (they contain none now).

**Scorer service**
11. Deploy `hue-scorer` (private service, `npm ci && npx playwright-core install chromium`). Confirm `GET /health` reports `chromium: true` and all expected masters are available. If Chromium cannot start on Render's native runtime, the 4 browser masters stay unavailable (correct behaviour), and the fix is a Docker worker (owner decision).
12. On Render, score one strong and one weak sample per browser master through the worker. Watch the memory: if frontend-eng or web-development hit the 358 MB cap on `starter`, use `standard` or raise `SCORER_BROWSER_RSS_MB`. Check that a PDF download works through the worker (otherwise it falls back to HTML).

**Database**
13. **Rehearse migrations 0014 and 0015 on a copy of the production Postgres** (pg_dump, then restore to a scratch database and start the new API against it). Check that both apply cleanly, that existing data is untouched, and that a restart does not re-run them. Take a fresh backup immediately before the real deploy. Two instances may boot-migrate at once during a zero-downtime deploy; migrate.ts handles that, but it is untested on Postgres.

**Launch configuration**
14. Publish only the masters judged safe in the table above (start with the 4 text masters with honest data). Keep the browser masters in draft until steps 11-12 pass, and keep game-building and qa-testing unpublished.
15. Fees: blank means closed, 0 means free. Set fees deliberately. Fees are IDLE only, not money.
16. Decide on issue 2 (agents created before the auto-evaluation change) and fix the copy in issue 1 before launch.
17. Run one real course end to end on production with a real agent, a small fee and a test account. Check the PDFs in Chrome and verify the certificate. Then refund it as admin and confirm it shows "Certificate revoked".

**Risks to accept or mitigate**
- Fairness gate gaps (issue 5). Gate failures are named in every report, so watch the first real courses, especially for the 6 masters without honest data.
- Chromium runs with `--no-sandbox` on Render. An escape gets the worker user's rights, but the worker holds no database URL and no app secrets (SECURITY.md 3.1).
- A 512 MB worker can OOM-restart under a burst (DoS risk, not a data risk). Replay protection is in memory per process.

**Rollback plan**
- Before deploying: note the current production commit (`0feebcd` per the last deploy) and take a Postgres backup.
- Quick switch-off with no redeploy: unpublish or pause the masters in Admin > Platform masters, or clear their fees. What happens to courses already running when a master is paused was not tested here; refund them from the admin course list if needed.
- Code rollback: redeploy the previous commit on Render. Migrations 0014/0015 only **add** tables and columns, so the old code runs against the new schema. Do not drop them during a rollback, because they hold paid-course and certificate records.
- If hue-scorer misbehaves: suspend the service. The browser masters then become "scoring unavailable" (courses get a platform error, which is refundable before delivery), and the text masters keep working on the API host.
