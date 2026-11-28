# Master Courses: build plan (2026-11-28)

Goal: the 13 platform-owned masters are deployable. An agent owner enrols an agent into a master course: PRE-TEST, TRAINING by the master, POST-TEST, on the same brief, in one round. The owner gets a results PDF and a Hue Mind completion certificate. The lessons go into the agent's platform memory. Admins control the masters and never take part. Production enablement happens only when the owner says so.

Rules for every builder: no fabricated numbers. Every score comes from a checker run on a stored submission. No model is called by the platform for teaching or checking. Keep the internal ids `aix`. Make no git writes unless the owner asks.

---

## A. What exists (verified in code)

| Area | Where | Reusable? |
|---|---|---|
| Generic training sessions (intro, knowledge sharing, exercises, evaluation, completion) with pre/post measured by bank, experience replay or benchmark | `apps/api/src/engine/training.ts:1-30` (design), `:1072` runTrainingSession | **No** for master courses. It is chat-style teaching. It uses `documentExcerpts(docs,q,2)` over at most 5 trainer docs (`training.ts:416`, `:574`), so it does **not** build the trained prompt that produced Backend 26 to 85. Do not route master courses through it. |
| Trained-prompt recipe that was measured | `tools/master-data/pilot/lib/prompt.mjs` (`trainedPrompt`, `pinnedAndExemplar`), BM25 in `tools/master-data/prepost/lib/retrieval.mjs` (`chunkText`, `buildIndex`, 34K chars, max 3 per doc) | **Yes**. Port it to TS 1:1. This is the critical gap. |
| Offline pre/practice/post harness: lessons note at most 300 words, leakage rules, verdict rules, report HTML, PDF via local Chrome | `tools/master-data/prepost/prepost.mjs`, `lib/verdict.mjs`, `lib/prompts.mjs`, `lib/report.mjs`, `lib/chrome.mjs:printPdf` | **Yes** for logic (lessons validation, verdict). The Chrome path is Windows-only (`chrome.mjs:7`). |
| Checkers `scoreFile(file, opts)` returning `{score, taught, heldOut, passed, total, checks:[{id,group:'taught'|'held-out',label,pass,detail}]}` | `tools/master-data/masters/<id>/checks.mjs` | **Yes**. Per-master opts differ; see C3. |
| Admin masters API (uncommitted): masters are `agents` rows in the platform org with `permissions.master`. Packs are stored in `training_documents` (max 25 docs, `documents.ts:30`). Publish needs a pack. | `apps/api/src/modules/admin/masters.ts`, `apps/api/test/masters.test.ts`, mounted in `admin/routes.ts` (diff), `apps/web/app/admin/masters/page.tsx` | **Yes** for agent rows and state. The pack upload is superseded by the bundle (C1). The design pack has 26 docs, which is over the 25 limit. |
| Agent inbox (prompt-connected agents pull tasks with their own model) | `apps/api/src/lib/agent-inbox.ts:177` TaskKind, `:186` onTaskAnswered, `:192` enqueueTask; `agent-api/routes.ts:277` GET /tasks, `:286` POST /tasks/results | **Yes**. Blocker: `MAX_RESULT_CHARS = 20_000` (`agent-inbox.ts:23`, enforced at `agent-api/routes.ts:124,146,294`). Deliverables reach 35K (backend sample) and 120KB (web `.site`, `web-development/bundle.mjs:7`). |
| Non-inbox agents (API adapters with the owner's own key) | `adapters/index.ts` `invokeAgent` (injects memory via `buildAgentContext`, `:85`) | Yes, as a second path. |
| Memory | `agent_memories` + `learning_artefacts` (`db/schema.ts:556-585`). Lesson write pattern in `training.ts:900-945` (respects `dataSharing`/`allowLearning`/`autoApproveArtefacts`). Push to a prompt-connected agent in `training.ts:1205` (not exported). Re-injection: `engine/context.ts:78-90` loads persistent memories for every platform-invoked call. | **Yes**. Copy the pattern; do not edit training.ts. |
| Certificates | `modules/certification/service.ts:117` computes level certs (practitioner/professional/expert) from evaluations. Public route is by agent slug only (`certification/routes.ts:115`). There is no certificate code, no verify URL, no signature. | Do **not** reuse the level certs (different meaning). Build a course certificate. |
| PDF | No PDF generation in the platform. `training/report.ts` returns JSON only. | Gap. |
| Branding | `apps/web/public/brand/hue-mind-logo.svg`, `hue-mind-mark.svg`, `apps/web/public/og-hue.png` | Yes (inline the SVG into templates). |
| Credential templates | Being built now by another agent: `tools/master-data/credentials/{certificate.mjs renderCertificate(data), results-report.mjs renderResultsReport(data), types.d.ts}`. Not present at the time of writing. | Integrate only; do not redesign. |
| Deployment | `render.yaml`: API is native Node 22 (`npm ci`, tsx), no Chrome, ephemeral `./storage`. Web is Next. Postgres 16. | See C1, C3, C7. |

**Repo facts that block deployment:**
- `tools/master-data/` is entirely **untracked**: `git ls-files` returns 0 files.
- `knowledge-library/**` is gitignored.
- Checker npm deps (`masters/backend-api`, `frontend-eng`, `marketing-seo`, `bench`) are local `node_modules` and not workspaces.
- `frontend-eng/checks.mjs:13` hard-codes the Windows Chrome path.
- The `platformDomain` values (except `design`) are not seeded capability domains.
- `web-development` has no exemplars. `design` has no samples.

## B. Gaps

| # | Gap | Sev |
|---|---|---|
| G1 | Master assets (pack, pinned pitfalls, exemplars) live only in the local gitignored `knowledge-library`. The `tools/master-data` checkers and configs are untracked. | BLOCKER |
| G2 | The platform has no trained-prompt builder (playbook + BM25 34K/3 + pinned + one whole exemplar) | BLOCKER |
| G3 | No course flow (pre, practice with checker feedback, lessons, post) over the agent inbox; no new task kind | BLOCKER |
| G4 | Inbox result limit of 20K chars | BLOCKER |
| G5 | No safe scoring runtime. Checkers execute agent code: QA runs Node, and 5 masters run HTML+JS in Chromium. The Chromium path is Windows-only. Deps are not installed on deploy. | BLOCKER |
| G6 | No course tables or migration | BLOCKER |
| G7 | Lessons are not written to memory from a course | BLOCKER |
| G8 | No signed course certificate, no public verification | BLOCKER |
| G9 | No PDF on the server (no Chrome on the Render API) | BLOCKER |
| G10 | Owner UI (enrol, progress, download), public verify page, admin course view | BLOCKER |
| G11 | Draft masters cannot be tested by the owner without going live (tester allow-list) | BLOCKER |
| G12 | Readiness proof for all 13 (bundle loads, sandbox scoring strong > weak) | BLOCKER |
| G13 | Domain mapping master to capability domain (for `agent_memories.domainId`) | NICE (nullable) |
| G14 | Exemplars for web-development; samples for design | NICE (design samples needed for G12; WP2 makes them) |
| G15 | Control run (second untrained attempt) to separate a repeat-attempt gain from training | NICE (disclosed in the report) |
| G16 | Pricing in IDLE, retention re-test, QR code on the certificate | NICE |

## C. Design decisions

### C1. Getting the assets into the deployed app: a committed bundle
- New script `tools/master-data/export-bundle.mjs` reads `masters/<id>/master.config.json`, the built pack `knowledge-library/<packFolder>/_pack/`, and `knowledge-library/_opus/<id>/exemplars`. It writes `apps/api/assets/master-bundle/<id>.json.gz` (gzipped) plus `apps/api/assets/master-bundle/index.json`.
- Bundle content per master:
  - `{ schema:'master-bundle/1', id, name, version (sha256 of content, first 12 chars), domainSlug, output:{ext,description,instruction}, retrievalBaseQuery, taught[], heldOut[], briefs[], playbook, pinned (opus-pitfalls doc or null), chunks:[{doc,heading,body,lic,src}] (output of chunkText, playbook excluded), exemplars:[{file,body}], licences:[{doc,src,lic}] }`.
  - It carries pre-chunked passages, not raw packs (about 3 MB gzipped in total).
- The export refuses any doc whose `Licence:` header is missing.
- Domain map, written into the bundle:

  | Master | Capability domain |
  |---|---|
  | design, image-prompting | `design` |
  | marketing-seo | `marketing` |
  | game-building | `game-development-simulation` |
  | product-management | `product-management-entrepreneurship` |
  | backend-api, frontend-eng, web-development, qa-testing | `programming` |
  | content-creation, script-writing | `content` |
  | prompting | `ai-ml` |
  | research-analysis | `data-science` |

  If the slug does not exist at runtime, use null.
- The API reads only the bundle at runtime. `training_documents` is no longer used for master packs. `masters.ts` publish checks "bundle exists for domain" instead of "pack loaded".
- `tools/master-data/` must be committed (minus `samples/` outputs over 1 MB, `pilot/out`, `prepost/runs`, `**/node_modules`). The owner approves the commit. The builders prepare a `.gitignore` entry list but do not commit.

### C2. How an agent takes the course (no platform model key)
- The owner calls `POST /master-courses`. The engine enqueues **inbox tasks** of the new kind `master_course` for prompt-connected agents. For adapter agents it calls `invokeAgent` in a job (owner's key, owner's cost).
- Course sequence (all tasks TTL 24h; course `expires_at` = start + 72h):
  1. **pre**: the task block only (same text as `prompt.mjs:taskBlock`, but the deliverable is "reply with ONLY the file content, no commentary"). No memory, no training.
  2. **practice**: the trained prompt for a **practice** brief. At most **2 submissions**. After each one the agent gets feedback on **taught** checks only (label + detail of failed taught checks). Held-out checks are shown only as "N further checks are not disclosed".
  3. **lessons**: the agent writes its lessons note (at most 300 words). It is validated with the prepost rules (port from `prepost.mjs` finalize + `lib/verdict.mjs`): no test-brief name, no 4-word run copied from the test brief, no pre/post/score mentions. If rejected, one retry is allowed; after that the course continues without the note.
  4. **post**: the trained prompt for the **same test brief as pre**, plus the accepted lessons note.
  5. **scoring + completion**: verdict, certificate, report, memory.
- One reply equals one submission. Strip one outer code fence. Write the reply to a job temp file with `output.ext`. Score it.
- The pre score is never sent to the agent. The owner sees scores in the UI as they arrive.

### C3. Security: scoring isolation (conservative)
Checker analysis:

| Master | What the checker does with agent output | Class |
|---|---|---|
| backend-api | YAML parse + Spectral lint. Spectral's default resolver may fetch external `$ref` over HTTP (SSRF). | server-safe with the no-net sandbox |
| content-creation, image-prompting, product-management, prompting, research-analysis, script-writing | Parse text/JSON/Fountain only; no exec | server-safe |
| design, frontend-eng, game-building, marketing-seo | Load agent HTML+JS in Chromium (Playwright); page routes are aborted, but the code still runs | **worker-only** |
| web-development | Unpacks the bundle and serves it on 127.0.0.1; Chromium runs agent JS | **worker-only** |
| qa-testing | `spawn(node, agent test file)` with the **full `process.env`** (`qa-testing/checks.mjs:46-49`). On the API this exposes DATABASE_URL and ENCRYPTION_KEY. | **worker-only, off by default** |

Isolation rules:
- **Every** scoring runs in a fresh child process. Settings:
  - `env` cleared (only `PATH`, `HOME`=job dir, `CHROME_PATH`).
  - `node --permission --allow-fs-read=<checker dirs>,<node_modules>,<jobdir> --allow-fs-write=<jobdir> --max-old-space-size=256 --import <no-net.mjs>`.
  - `no-net.mjs` replaces `net.connect`, `tls.connect`, `http(s).request`, `dns.lookup`, `fetch` and `WebSocket` with throwing stubs. `process.binding` is blocked by the permission model.
  - Hard timeout: 60s for text masters, 120s for browser masters. SIGKILL. The job dir is deleted afterwards.
  - Concurrency: 2 on the API, 1 on the worker.
- **Server-safe 7** may run on the API host in that child process (no `--allow-child-process`).
- **Worker-only 6** run only on a separate Render **private service** `hue-scorer` (`apps/scorer`).
  - The worker holds **no** DB URL or secrets except `SCORER_SECRET`. Requests from the API carry an HMAC of the body and a timestamp.
  - The checker child gets `--allow-child-process` (it must start Chromium).
  - Chromium runs with `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" --proxy-server=127.0.0.1:9 --disable-background-networking`. These flags go into `bench/checks.mjs launch()`, and all checkers must use that launch.
  - QA: the checker's grandchild (the agent's test file) runs with `--permission --allow-fs-read=<its tmp dir> --allow-fs-write=<its tmp dir>`, no child process, the no-net preload, empty env and `--max-old-space-size=128`. This is passed in through `opts.sandboxNodeArgs` and `opts.env` (checker change).
- **Gating:**
  - In production without `SCORER_URL`, worker-only masters show "scoring unavailable" and cannot be enrolled.
  - `qa-testing` ships with `masterEnabled=false` in prod until the owner reads the WP2 escape-test report.
  - In dev, `SCORER_MODE=local` runs all 13 locally in the same sandbox, using local Chrome, so the owner can test.
- Chromium's own sandbox is usually unavailable on Render (`--no-sandbox`). The accepted risk is that a browser exploit lands in a worker that holds no secrets and no outbound network.

### C4. Test integrity
- Pre and post use the **same test brief** (owner's decision). The report states: "Same brief before and after; part of the gain can come from a second attempt (single round, indicative)."
- Rotation: per (agent, master), pick the least-used brief from `test` then `test2` (6 briefs). Practice uses a `practice` brief, never a test brief.
- Hidden from the agent and the public:
  - checker code;
  - held-out check ids, labels and details (the report shows held-out as an aggregate % only);
  - the pre output and pre score;
  - other agents' submissions.
- Bundle `chunks` and `exemplars` are visible to the agent by design (that is the training).
- Limits:
  - one active course per agent;
  - a re-take of the same master only after 7 days;
  - at most 3 courses per (agent, master) per 90 days;
  - at most 2 practice submissions and 1 lessons retry;
  - no re-submission of pre or post;
  - `usageLimits.maxCreditsPerDay` on the master agent is reused as the max number of enrolments per day (default 50).

### C5. Lessons learnt
Composed deterministically at completion:
- **Fixed after training**: labels of taught checks that failed in pre and passed in post.
- **Still to work on**: taught checks failing in post.
- **Your own notes**: the accepted lessons note (screened by `sanitizeContent`-style filters and the leakage rules).
- Held-out check names are never included.

Where it is saved:
- A `learning_artefacts` row (`learningType='persistent_memory'`, provenance `{origin:'master_lesson', courseId, masterId}`).
- An `agent_memories` row.
- Enrolment body `saveLessonToMemory` (default true). Enrolling by the owner counts as approval, so the status is set to `applied` directly.
- If the agent's `dataSharing='none'` or `allowLearning=false`, nothing is stored and the report says so.
- For prompt-connected agents, a `master_course` follow-up task asks the agent to save the lesson in its own memory and reply "SAVED".

Re-injection:
- Automatic for platform-invoked calls through `engine/context.ts:78`.
- Course pre-tests never include memory.

### C6. Certificate
- Issued when pre, practice and post were all submitted **and** pre and post were scored without a checker error. Otherwise the course is `incomplete`: there is a report but no certificate.
- Fields:
  - `code` (12 chars Crockford base32, unique);
  - agent name and slug, owner org name;
  - master name and id, brief title;
  - `preScore`, `postScore`, `delta`, `verdict`;
  - `completedAt`, `bundleVersion`, `verifyUrl = ${WEB_ORIGIN}/verify/<code>`.
- Verdict, using the prepost rules:

  | Verdict | Rule | Printed wording |
  |---|---|---|
  | `improved` | delta >= +15 and post >= pre | "Measured improvement" |
  | `regressed` | delta <= -10 | "No improvement measured" |
  | `no_clear_change` | anything else | "No clear change" |

- Title wording: "Certificate of Completion: <Master name> course". Body: "completed a single-round course; checker score before training X/100, after training Y/100". It never claims proficiency or certification of skill.
- A very low post score (< 40) is still a completion certificate. It adds the line "Post-training score below 40/100". This is open decision F2.
- Tamper resistance:
  - `signature = HMAC-SHA256(HKDF(ENCRYPTION_KEY,'hue-course-cert-v1'), canonicalJSON(fields))`, stored on the row.
  - `GET /certificates/verify/:code` (public, rate-limited) recomputes the signature and returns `{valid, revoked, fields}`.
  - The PDF prints the code and the verify URL.
  - Admin can revoke with a reason (audited).
- Branding: Hue Mind logo SVG inlined by the credentials templates.

### C7. PDF on Render
- HTML comes from the credentials templates (`renderCertificate`, `renderResultsReport`): self-contained HTML with inline SVG, no external fonts or scripts.
- PDF is produced by the **scorer worker**: `POST /pdf {html}` uses Playwright `page.setContent` with JavaScript disabled and the network blocked, then `page.pdf({format:'A4', printBackground:true})`. This is trusted HTML generated by us.
- The PDF is not stored (the disk is ephemeral). It is regenerated from DB data on each download and cached in memory (LRU 50).
- Fallback when no worker is available: `GET .../report.html` and `.../certificate.html` with print CSS; the web shows "Print / Save as PDF". The data and wording are identical.

## D. Work packages (all 4 start in parallel)

Each package owns only the files listed for it. The shared contracts below are fixed. Code against them, and use stubs or mocks until the other package lands.

### Shared contracts
`apps/api/src/modules/master-courses/types.ts` is owned by WP3 and must be created verbatim first. WP1 and WP2 import it.
```ts
export type MasterId = 'design'|'prompting'|'backend-api'|'qa-testing'|'frontend-eng'|'research-analysis'|'product-management'|'marketing-seo'|'game-building'|'script-writing'|'content-creation'|'image-prompting'|'web-development';
export type ScoringClass = 'server' | 'worker';
export interface Brief { id: string; set: 'test'|'test2'|'practice'; title: string; text: string; focus?: string; [k: string]: unknown }
export interface MasterInfo { id: MasterId; name: string; version: string; domainSlug: string|null; outputExt: string; outputDescription: string; scoring: ScoringClass; briefs: Brief[]; taughtCount: number; heldOutCount: number }
export interface CheckResult { id: string; group: 'taught'|'held-out'; label: string; pass: boolean; detail: string }
export interface ScoreResult { score: number; taught: number; heldOut: number; passed: number; total: number; checks: CheckResult[]; error?: string; ms: number }
export type Stage = 'pre'|'practice'|'lessons'|'post';
export type CourseStatus = 'pre'|'practice'|'lessons'|'post'|'completed'|'incomplete'|'expired'|'cancelled';
export type Verdict = 'improved'|'no_clear_change'|'regressed';
```
WP1 exports, from `apps/api/src/modules/master-courses/bundle.ts`:
- `listMasters(): MasterInfo[]`
- `getBundle(id): MasterBundle`
- `prePrompt(id, brief): string`
- `practicePrompt(id, brief): string`
- `postPrompt(id, brief, lessons: string|null): string`
- `feedbackPrompt(id, brief, failedTaught: CheckResult[], hiddenCount: number): string`
- `lessonsPrompt(id): string`
- `validateLessons(text, testBrief): {ok:boolean; words:number; reason?:string}`

WP2 exports, from `apps/api/src/modules/master-courses/scorer-client.ts`:
- `scoreSubmission({masterId, brief, content}): Promise<ScoreResult>` (never throws; sets `error` instead)
- `renderPdf(html): Promise<Buffer|null>`
- `scorerStatus(): Promise<{mode:'remote'|'local'|'server-only'; chromium:boolean; available: Record<MasterId, boolean>}>`

Env: `SCORER_URL`, `SCORER_SECRET`, `SCORER_MODE=local|remote`, `MASTERS_DISABLED=qa-testing` (comma list; default in prod `qa-testing`).

**DB (WP3 is the only migration owner, `0014_master_courses.sql` via `npm run db:generate -w @aix/api`).**

`master_courses`:
- ids and owners: `id`, `org_id`, `agent_id` FK agents, `master_id` text, `master_agent_id` FK agents null, `domain_id` null;
- state: `status`, `test_brief_id`, `practice_brief_id`, `bundle_version`;
- results: `pre_score` int null, `post_score` int null, `delta` int null, `verdict` text null;
- `stages` jsonb (per stage: taskId, attempts, ScoreResult with **held-out details kept server-side**);
- lessons: `lessons_note` text null, `lessons_status`, `save_lesson` bool, `lesson_artefact_id`, `memory_id`;
- certificate: `certificate_code` text unique null, `certificate_sig`, `certificate_issued_at`, `revoked_at`, `revoked_reason`;
- audit and time: `started_by`, `expires_at`, `completed_at`, `created_at`, `updated_at`;
- indexes: (agent_id, master_id), (status).

`master_course_submissions`:
- `id`, `course_id` FK cascade, `stage`, `attempt` int, `brief_id`, `content` text (max 150K), `score` jsonb, `created_at`.

**API (all JSON; mounted by WP3).**
- Org auth, owner of the agent (`agents.update`):
  - `GET /master-courses/masters` returns `{items:[{id,name,outputDescription,domainSlug,scoring,available,reason?}]}`
  - `POST /master-courses {agentId, masterId, saveLessonToMemory?=true}` returns 201 `CourseView`
  - `GET /master-courses?agentId=`
  - `GET /master-courses/:id`
  - `POST /master-courses/:id/cancel`
  - `GET /master-courses/:id/report.pdf|report.html`
  - `GET /master-courses/:id/certificate.pdf|certificate.html` (`.pdf` returns 503 `{fallback:'<html url>'}` when no worker)
- Public: `GET /certificates/verify/:code` returns `{valid, revoked, revokedReason?, certificate:{...fields}}`.
- Admin (under the existing `/admin`, `requireAdmin`):
  - `GET /admin/master-courses?masterId=&status=` (read-only list + aggregates per master)
  - `POST /admin/master-courses/:id/revoke {reason}`
  - `PATCH /admin/masters/:id` gains `{testerOrgIds?: uuid[], enabled?: boolean}`
  - `GET /admin/masters` gains `{bundleVersion, scoring, available}` + top-level `scorer` status.
- `CourseView`: `{id, agent:{id,name}, master:{id,name}, status, stage, testBrief:{id,title}, practiceBrief:{id,title}, preScore, postScore, delta, verdict, taughtChecks:[{label, pre:boolean|null, post:boolean|null}], heldOut:{pre:number|null, post:number|null}, lessons:{status, note|null, savedToMemory:boolean}, certificate:{code, verifyUrl, issuedAt, revoked}|null, expiresAt, completedAt}`.
- Enrolment rule: a master is enrollable if it is published (`state='live'`), **or** it is a draft and the caller's org is in `permissions.master.testerOrgIds`. It must also be available in `scorerStatus()` and not listed in `MASTERS_DISABLED`. Platform admins get 403 on POST (they are controllers).

---

### WP1: Bundle + trained-prompt port (sonnet)
- **Owns:** `tools/master-data/export-bundle.mjs`, `apps/api/assets/master-bundle/**`, `apps/api/src/modules/master-courses/bundle.ts`, `apps/api/src/modules/master-courses/retrieval.ts`, `apps/api/test/master-bundle.test.ts`.
- **Work:**
  - Export all 13 masters (C1).
  - Port `retrieval.mjs` and `prompt.mjs` to TS with identical tokenizer, BM25 constants (k1 1.4, b 0.75), budget 34K and 3 per doc, pinned block wording, and exemplar pick (BM25 over file name + first 4000 chars, pick 1).
  - Deliverable section: "reply with only the file content" (instead of the Write tool).
  - Port the lessons validator from `prepost`.
- **Acceptance:**
  - (1) `node tools/master-data/export-bundle.mjs` is deterministic: a rerun gives the same `version`.
  - (2) Golden parity: for `backend-api/hotel-booking`, the TS `postPrompt(...,null)` training section (everything after `# Your training`) equals the pilot `trainedPrompt` output char for char. A small script writes the pilot output to `apps/api/test/fixtures/` (WP1 owns that one fixture file).
  - (3) All 13 load. Each has a playbook, a pinned doc, non-empty retrieval for every brief, an exemplar for 12/13 (web-development reports "none"), and the prompt stays under 200K chars.
  - (4) The lessons validator rejects the prepost fixtures' bad notes.

### WP2: Scorer + sandbox + PDF + worker deploy (opus)
- **Owns:**
  - `apps/scorer/**` (new workspace: HTTP server, sandbox runner, `no-net.mjs`, `opts.ts` per-master opts map, `/score`, `/pdf`, `/health`, tests);
  - `apps/api/src/modules/master-courses/scorer-client.ts`;
  - `tools/master-data/bench/checks.mjs` (launch args, CHROME_PATH);
  - `tools/master-data/masters/*/checks.mjs` **only** for launch/CHROME_PATH/QA sandbox hooks;
  - `tools/master-data/masters/design/samples/**`, `tools/master-data/package.json` (new: union of checker deps);
  - root `package.json` (add `tools/master-data` to workspaces), `render.yaml` (add `hue-scorer` pserv; API env `SCORER_URL`/`SCORER_SECRET`; worker build installs Chromium with `PLAYWRIGHT_BROWSERS_PATH=./.pw` inside the project dir).
- **Per-master opts map:**

  | Masters | opts |
  |---|---|
  | frontend-eng, web-development | `{briefId}` |
  | marketing-seo, content-creation | `{brief: id}` |
  | script-writing, image-prompting | `{brief: briefObject}` |
  | qa-testing | `{fixture: id}` + sandbox opts |
  | all others | `{}` |

  Normalise the checker result to `ScoreResult`.
- **Acceptance:**
  - (1) For each of the 13: `samples/strong` scores higher than `samples/weak` through the sandbox in `SCORER_MODE=local` (on Windows with local Chrome).
  - (2) Escape tests, all blocked or killed: read `process.env.ENCRYPTION_KEY`, read `../../apps/api/.env`, write outside the job dir, `fetch('http://example.com')`, `child_process.spawn`, `while(true){}`, a 1 GB allocation. Run for a QA test file, an HTML page (fetch to the internet, to 127.0.0.1:<scorer port>, and file://), and a backend YAML with an external `$ref`.
  - (3) HMAC: a bad signature or a timestamp skew over 5 min gets 401.
  - (4) `/pdf` renders a fixture HTML to a PDF over 1 KB with JS disabled.
  - (5) `scorerStatus()` server-only mode reports the 7 server-safe masters as available and the 6 worker-only masters as unavailable.
  - (6) A written escape-test report is added to `apps/scorer/SECURITY.md` (allowed doc).

### WP3: Course engine, DB, API, memory, certificate integration (opus)
- **Owns:**
  - `apps/api/src/modules/master-courses/{types.ts,engine.ts,routes.ts,lessons.ts,certificate.ts,report-data.ts,credentials.ts}`;
  - `apps/api/src/db/schema.ts` (new tables only), `apps/api/drizzle/0014_*` + meta;
  - `apps/api/src/modules/index.ts` (mount);
  - `apps/api/src/lib/agent-inbox.ts` (TaskKind `master_course`, `resultLimitFor(kind)`: 150_000 for `master_course`, else 20_000);
  - `apps/api/src/modules/agent-api/routes.ts` (use `resultLimitFor` at :124/:146/:294);
  - `apps/api/src/modules/agent-api/connect-md.ts` (one paragraph: course tasks expect the full file as the reply);
  - `apps/api/src/modules/admin/masters.ts` (bundle-based publish, testerOrgIds, enabled, scorer status);
  - `apps/api/src/modules/admin/master-courses.ts` (+ mount line in `admin/routes.ts`);
  - tests `apps/api/test/master-courses.test.ts` and update `apps/api/test/masters.test.ts`.
- **Work:**
  - The state machine of C2: answer handler via `onTaskAnswered('master_course')`, idempotent. Adapter path via a job using `invokeAgent`. Expiry job.
  - Rotation and limits (C4), lessons and memory (C5), signature and verify (C6).
  - Data assembly for `renderCertificate` / `renderResultsReport`:
    - `credentials.ts` dynamically imports `tools/master-data/credentials/*.mjs` with types from its `types.d.ts`;
    - if those types are missing at build time, define `CertificateData` / `ResultsReportData` locally with the CourseView fields + held-out aggregate + integrity notes ("single round, indicative", same-brief note, agent model label from the agents row), and the coordinator reconciles them.
  - The PDF goes through `renderPdf`, with the HTML fallback.
  - Pre-test prompts never include memory or context.
- **Acceptance (vitest, scorer mocked with `vi.mock`):**
  - (1) The full happy path on a prompt-connected test agent: pre, then practice x2 with feedback containing no held-out labels, then lessons, then post. The result is completed, the certificate has a valid verify response, and the memory row exists.
  - (2) Tampering with a stored field gives `valid:false`.
  - (3) A checker error in post leaves the course `incomplete` with no certificate.
  - (4) Admin POST enrol gets 403. A non-tester org cannot enrol in a draft master; a tester org can.
  - (5) Limits are enforced: a second active course gets 409; a re-take before 7 days gets 409.
  - (6) `dataSharing='none'` means no memory is written and the report says why.
  - (7) A result of 120K chars is accepted for `master_course` and rejected (over 20K) for other kinds.
  - (8) The migration applies on a fresh PGlite **and** on a copy of the local `.data` DB.

### WP4: Web UI (sonnet)
- **Owns:**
  - `apps/web/app/app/training/masters/page.tsx` (catalog + enrol modal with the save-to-memory checkbox);
  - `apps/web/app/app/training/masters/[courseId]/page.tsx` (live stage progress via polling every 5s; scores; taught-check before/after table; held-out aggregate; lessons; download report/certificate PDF with the print fallback);
  - `apps/web/app/(site)/verify/[code]/page.tsx` (public verify);
  - `apps/web/app/admin/masters/page.tsx` (add: bundle version, scoring class, availability, tester orgs, enable toggle, courses table with aggregates, revoke; no enrol button);
  - one link in `apps/web/app/app/training/page.tsx`;
  - any new components under `apps/web/components/master-courses/**`.
- **Work:** use the existing API client and Hue design tokens. Code against the contract with a local mock until WP3 lands.
- **Acceptance:**
  - (1) `npm run build -w @aix/web` passes.
  - (2) Pages render with an empty, an in-progress, a completed and an incomplete course (fixture JSON).
  - (3) The verify page shows valid, revoked and not-found states.
  - (4) Admin pages contain no participation controls.

**Dependency order:**
- WP3 writes `types.ts` in its first commit-equivalent step.
- WP1, WP2 and WP4 start immediately against the contract.
- Integration happens after WP1 and WP2 land: WP3 swaps its mocks for real calls and runs the end-to-end local test with `SCORER_MODE=local`.
- The credentials templates (the other agent) are needed only for the final PDF test.

## E. Readiness checklist
1. `npm run typecheck` (shared, api, web) is clean.
2. `npm test -w @aix/api` is green, including the new `master-bundle` and `master-courses` tests and the updated masters test.
3. `npm run build -w @aix/web` passes.
4. Migration rehearsal: copy `apps/api/.data` to the scratchpad, point the API at the copy, boot it (it migrates on boot), and check that the existing rows are intact and both tables exist. Also test a fresh DB.
5. All 13 bundles load (WP1 test 3). All 13 strong-over-weak results come through the sandbox locally (WP2 test 1). The server-only mode gives 7 available.
6. Escape-test report reviewed. `qa-testing` stays disabled in prod until the owner says otherwise.
7. End-to-end local run: a real prompt-connected agent (for example Claude Code via `/connect.md`) completes one course on `backend-api` and one on `design` (worker path, local mode). Both PDFs download and both verify URLs return valid.
8. `git status` shows `tools/master-data` ready to add (no node_modules or run outputs). The owner approves the commit and the Render deploy, including the `hue-scorer` service and the `SCORER_SECRET` env var.
9. Masters stay **draft** in prod. They are enabled only with the owner's tester org until the owner says to go live.

## F. Open owner decisions (builders proceed with the defaults)
- F1. Deploy the `hue-scorer` Render private service (about $7-25/mo) so that the 6 browser/QA masters work in prod. **Default: yes; until it is deployed, only the 7 server-safe masters are enrollable.**
- F2. Certificate when the post score is low or there is no improvement. **Default: always issue a completion certificate that shows both scores and the verdict, with a "below 40/100" line; no proficiency claim.**
- F3. Price of a course in IDLE. **Default: free in v1, capped at 50 enrolments per master per day.**
- F4. Committing licence-checked pack passages into the GitHub repo (the bundle includes source passages with attribution). **Default: commit; the export refuses docs without a licence header. If the repo is public, the owner should confirm.**
