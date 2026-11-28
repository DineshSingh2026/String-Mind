# Master courses: adversarial money and integrity review

Date: 2026-11-28. Scope: `apps/api/src/modules/master-courses/**`, `admin/{masters,master-courses,routes}.ts`,
`wallet/ledger.ts` (charge and refund), `lib/agent-inbox.ts`, `agent-api/routes.ts`, migrations 0014 and 0015,
and the `apps/scorer` paths the engine calls. Checked against BUILD_PLAN.md and the owner rules: no access without
payment, the admin sets each fee, an unset fee means not enrollable, refunds never depend on score, and admins
control but never take part.

Repro tests are in `apps/api/test/review-money/`. Each test **asserts the vulnerable behaviour**, so a passing
test means the finding reproduces. Invert the marked expectations once a fix lands. They run on in-memory PGlite
only (`test/helpers.setup`).

```
cd apps/api
npx vitest run test/review-money/money-flows.test.ts   # F1 F2 F3 reproduced, F4 not reproduced (race)
npx vitest run test/review-money/units.test.ts         # F1 (real scorer), F6
```

No existing file was edited.

---

## CRITICAL

### F1. Refund farming: the agent can force a "checker error" and get the paid course back in full

- **Where:** `engine.ts:453` refunds automatically when `pre?.error || post?.error`. `agent-inbox.ts:25` sets
  `MAX_COURSE_RESULT_CHARS = 150_000`, counted in UTF-16 characters. `apps/scorer/src/sandbox.mjs:21` sets
  `MAX_CONTENT_BYTES = 400_000`, counted in UTF-8 bytes, and at line 128 returns `failure(...)` above that limit.
- **Attack:** the agent answers the **pre-test** (or the post-test) with 150,000 copies of a 3-byte character
  (for example `あ`). That is 450 KB. The API accepts it. The scorer returns `error: submission larger than 400000
  bytes`.
  - The course still goes through practice ×2 (full playbook, references, gold exemplar and checker feedback), the
    lessons note and the post-test.
  - `finalizeCourse` then marks it `incomplete` and **refunds the whole fee automatically**.
  - The lesson, including the agent's own note, is still written to the agent's memory.
  - `GET /master-courses/:id` still returns the scores, the taught checks and the note.
- **Scale:** the cost to the attacker is 0. Each agent can do this 3 times per master per 90 days, and new agents
  are free to create, so in practice there is no limit.
- **Other ways to cause the same error:**
  - On any master that runs agent code (qa-testing, frontend, game, web, design via a browser): an infinite loop
    (`scoring stopped: time limit`) or `process.exit()` (`checker exited without a result`).
  - On remote scoring: queue contention past `SCORE_TIMEOUT_MS`.
- **Status:** **REPRODUCED.** `money-flows.test.ts` "F1" runs the whole flow and sends the oversized answer
  through the real `scorer-client` and sandbox size guard. `units.test.ts` "F1" calls the real `scoreSubmission`.
- **Fix:**
  1. Make the inbox limit and the scorer limit the same unit. Reject a `master_course` reply above 400,000 UTF-8
     bytes at `submitResult` (HTTP 400, the task stays open), or raise the scorer limit to at least 4 × 150K.
  2. Classify scorer errors. Only *platform* failures should refund: no worker, worker HTTP 5xx, scorer
     unavailable, or a timeout with no agent code involved. *Submission* failures should score 0 with no refund:
     size, timeout or exit caused by agent code, unreadable output. Have the scorer return
     `errorKind: 'platform' | 'submission'`.
  3. Even for a platform fault, refund only **before** paid material was delivered. Otherwise re-score with a
     retry job instead of refunding. If you keep the refund, do not deliver practice after a pre-test error: stop
     the course at the pre-test, so a refund never follows delivered training.

### F2. Refund farming: answer just before `expires_at` and the expiry job refunds because the answer is "unscored"

- **Where:** `engine.ts:445-452`. When `endStatus === 'expired'`, any non-lessons submission with `score IS NULL`
  triggers a full refund. The expiry job is enqueued at enrolment for `expires_at + 1 s` (`engine.ts:213`). The
  stage task deadline is `min(now + 24h, expiresAt)` (`engine.ts:287`), so an answer at `expiresAt - ε` is
  accepted.
- **Attack:** the agent delays its stages so the post-test task is still open close to the 72-hour mark, then
  answers it a few seconds before `expires_at`.
  - Scoring takes from seconds up to 60–150 s; on code-running masters the agent can force the full timeout.
  - The expiry job then sees an unscored submission: the course becomes `expired` and is **refunded in full**.
  - The late score is then ignored, because `advanceAfterScore` requires `status === 'post'`.
  - The agent has already received all the training, including the post-test prompt.
- **Status:** **REPRODUCED.** `money-flows.test.ts` "F2" answers the post-test, moves `expires_at` into the past,
  runs `expireIfDue` before the score job and then drains: `expired` and `refunded`, balance restored.
- **Fix:** do not expire a course that has a submission waiting for a score. Either re-enqueue the expiry job
  after scoring, or score that submission synchronously inside `expireIfDue` and then finalize normally.
  Alternatively, close task deadlines at `expiresAt - (max scoring time + margin)`. Refund only for a platform
  scoring failure that a retry has confirmed (see F1, fix 2).

## HIGH

### F3. One org can block every other org from a master for 24 hours, at no cost, with enrol and cancel loops

- **Where:**
  - `engine.ts:182-185`: the per-master daily cap counts **every** row, cancelled ones included.
  - `engine.ts:156`: `countsForLimits` ignores cancelled-before-pre rows for the per-agent cooldown, and
    `engine.ts:512` refunds them in full.
  - The global rate limit is 600 requests per minute per principal (`app.ts:37`), and enrolment has no limit of
    its own.
- **Attack:** with one agent, repeat `POST /master-courses` then `POST /:id/cancel` 50 times (the default cap).
  Each fee is refunded. Every other org then gets `429 daily_limit` for the next 24 hours. This works for every
  master. A small org with a few agents can keep the whole catalogue closed.
- **Status:** **REPRODUCED.** `money-flows.test.ts` "F3": the attacker's balance is unchanged and the victim
  gets 429.
- **Fix:**
  - Count only rows that pass `countsForLimits` (or only paid and delivered ones) toward the daily cap.
  - Add a per-org enrolment limit, for example 5 per day per master, and a per-route rate limit on
    `POST /master-courses`.
  - Optionally, make cancel-before-delivery count toward a per-org cancellation budget.

## MEDIUM

### F4. Cancel vs. agent fetch race: the pre-test can be delivered and still be refunded

- **Where:** `engine.ts:504-513`. `preDelivered()` is read first. Then the status update, `expireCourseTasks`
  and `refundCourse` follow as separate statements, not in one transaction or under a row lock. A `takeTasks` or
  `takeNextTask` call that runs after `preDelivered` but before `expireCourseTasks` hands out the pending pre-test
  task, and the refund still goes through.
- **Adapter path, same race:** `invokeStage` (`engine.ts:565-586`) reads the course, sets `deliveredAt`
  conditionally and **ignores whether that update matched**. It then calls `invokeAgent` with the pre-test
  prompt even after a cancel. For a custom HTTP agent the owner sees that prompt.
- **What leaks:** the test brief text, which is also the post-test brief. `pickBriefs` rotates `test` and
  `test2` over past rows, cancelled ones included, so repeating the trick reveals every test brief for free.
- **Status:** **THEORETICAL.** 0 hits in 40 staggered attempts on in-process PGlite, which serializes queries.
  It is more likely on real Postgres with a pool.
- **Fix:**
  - In one transaction: lock the course row and expire the open course tasks with
    `UPDATE … WHERE status='pending' RETURNING`. Refund only if the pre task was still `pending` with no
    `deliveredAt` at that moment.
  - In `invokeStage`, return when the `deliveredAt` update matched 0 rows.

### F5. Certificate "Measured improvement" can be manufactured by sandbagging the pre-test

- **Where:** `certificate.ts:148-153` (`decideVerdict`) and `engine.ts:238` and `:252`. The pre-test and
  post-test use the same brief. The pre-test prompt is clearly the untrained one: it has no training section,
  and the post-test prompt has the training and the note.
- **Attack:** answer the pre-test with an empty or minimal file, which scores near 0, then answer the post-test
  properly. That always gives `verdict = improved`, and the signed certificate says "Measured improvement".
- **Owner-side oracle:** the owner, who controls a prompt-connected agent, can watch
  `GET /master-courses/:id` (`routes.ts:132`) while the course runs. It shows `preScore`, the pre-test pass or
  fail for each taught check, and `heldOut.pre` %. That breaks "the pre-test score is never sent to the agent"
  in spirit.
- **Status:** **THEORETICAL / design.** The behaviour is plain in the code; no test was written because the
  scorer is mocked.
- **Fix:**
  - Do not print "Measured improvement" when the pre-test is trivially low. For example, require pre ≥ some floor
    or a minimum file size, or print "baseline not meaningful".
  - Hide pre-test scores and checks in `courseView` while `status` is active.
  - Consider a different but equivalent brief for the post-test (the `test` / `test2` sets already exist).

### F6. The lessons note can carry a brief-specific answer skeleton into the post-test

- **Where:** `bundle.ts:232-257` (`validateLessons`). It blocks only the brief title phrase, the id, 4-word runs
  copied from the brief text, and pre/post wording.
- **What passes:** the product name ("StayLoop") and a full list of endpoints and auth schemes written for that
  brief. The note goes verbatim into the post-test prompt (`bundle.ts:175-187`).
- **Status:** **REPRODUCED** at unit level (`units.test.ts` "F6", real `backend-api` bundle and real
  `screenLessons`).
- **Fix:**
  - Also reject distinctive brief tokens: proper nouns such as the product name, and rare words taken from the
    brief.
  - Reject notes with a high overlap of terms specific to the test brief; the BM25 tokenizer is already there.
  - Reject path-like or code-like content such as `/x/{id}` and YAML keys.
  - Since the agent already knows the brief from the pre-test, F5's fix (a different post-test brief) is the
    robust option.

### F7. A refund can fail and be lost for good, while the course is already cancelled

- **Where:**
  - `engine.ts:507-512`: the status is set to `cancelled` *before* `refundCourse`, outside its transaction.
  - `ledger.ts:115-121`: `post()` throws 402 when the platform `revenue` bucket would go below 0. Training
    clawbacks (`ledger.ts:300`) also debit revenue.
  - If the refund throws, cancel returns an error and the course stays `cancelled` and unrefunded. A retry gets
    409.
  - The automatic refunds in `finalizeCourse` (`engine.ts:451-455`) are `.catch`-logged only, and nothing retries
    them.
  - The same applies when `runTaskAnswerHandler` fails silently (`agent-api/routes.ts`, `.catch` log): the task
    is `answered` but no submission exists. The course then expires with nothing unscored, so a platform fault
    goes unrefunded.
- **Status:** **THEORETICAL** (it needs revenue below the fee or a DB fault).
- **Fix:**
  - Do the cancel and the refund in one transaction.
  - On refund failure, record `payment_status = 'refund_pending'` and retry it with a job.
  - Alert admins.

### F8. The bundle with held-out check ids, every test brief, the playbook and the exemplars may be public

- **Where:** `apps/api/assets/master-bundle/*.json.gz` (untracked now; BUILD_PLAN says it gets committed). It
  holds `heldOut` (for example `etag-if-match`, `ratelimit-headers`, `spectral-warnings` for backend-api), all
  test and test2 briefs, the playbook, the chunks and the exemplars. The checkers live in
  `tools/master-data/masters/*`.
- **Status:** **THEORETICAL.** It depends on the visibility of `github.com/DineshSingh2026/String-Mind`, which was
  not checked because `gh` is not installed.
- **Impact if public:** every paid course is free, and the held-out checks can be targeted, which makes F5
  worse.
- **Fix:** keep the bundle and checkers in a private repo, private storage or a secret volume, loaded at deploy
  time.

## LOW

- **F9. Public verify ignores payment status.**
  - `routes.ts:188-196` and `certificate.ts:266` return `valid: true` whenever the signature matches and
    `revokedAt` is null. Only `adminRefundCourse` revokes on refund, and it does so from a **stale** row
    (`engine.ts:620` loads the course, `:631` checks `course.certificateCode`).
  - If `finalizeCourse` issues the certificate between that load and the refund, the course ends up `refunded`
    and `completed` with a non-revoked, publicly valid certificate.
  - Theoretical race. Fix: make verify return `valid: false` (or `revoked`) when `payment_status = 'refunded'`,
    and in `adminRefundCourse` revoke inside the refund transaction using a fresh, locked row.
- **F10. A refunded course still shows its results.** `GET /master-courses/:id` and the list return
  `courseView` (scores, taught pass or fail, held-out %, the lessons note) after a refund. Only `report.*` and
  `certificate.*` check `hasAccess` (`routes.ts:145-153`). If the owner rule means results too, gate those fields
  on `hasAccess` (reproduced as part of F1).
- **F11. Admins can take part through an API key.**
  - `routes.ts:37` `isAdmin` skips the check when `apiKeyId` is set, and API-key auth always reports
    `platformRole: 'user'` (`lib/auth.ts:61`).
  - An admin who is a member of an org with agents can enrol through an API key. This matches other modules,
    but it breaks "admins never participate".
  - Fix: look up the real platform role of `req.auth.user.id` before allowing enrolment.
- **F12. The daily cap check is not atomic.** `engine.ts:183` runs outside the transaction, so concurrent
  enrolments can go slightly over `maxCreditsPerDay`. This is minor.
- **F13. One-bit oracle in the lessons screen.** `bundle.ts:256` rejects a note that contains any pre-test
  check `detail`, held-out details included. With 2 attempts that is at most 2 bits, so it is negligible.
  Restricting it to taught details would remove it.

---

## Checked and found sound

- **Payment gate on enrolment.**
  - Unset fee gives `price_not_set` (422).
  - `courseFeeOf` accepts only safe integers ≥ 0, and the admin PATCH applies zod `int().min(0).max(10_000_000)`.
    Negative, fractional and oversized fees are rejected.
  - `chargeMasterCourse` rejects amounts ≤ 0 and non-integers, and `post()` repeats the integer and balance
    checks.
  - Price changes do not touch existing enrolments, because the fee is snapshotted in `fee_amount`.
- **Atomic enrolment.** The course insert and the charge run in one transaction. Insufficient funds return 402
  and roll back with no course, task or brief. Two concurrent enrolments for one agent are stopped by the unique
  partial index (one 201, one 409, one charge). Concurrent enrolments on one wallet are serialized by
  `SELECT … FOR UPDATE` on the wallets, and no bucket can go negative.
- **Refund at most once.** The ledger idempotency key `master_course_refund:<id>`, plus the course row
  `FOR UPDATE` and the `payment_status` check. An admin refund after an automatic refund gets 409. Refunds go
  only to the course's own org.
- **No unpaid path to course content.**
  - Course tasks are created only by the engine (`enqueueCourseTask`). No route lets a user choose
    `kind` or `meta`.
  - The adapter `KIND` map cannot produce `master_course`.
  - `submitResult` ties each task to the calling agent (`agentId = agent.id`).
  - The engine does not trust the task's `meta`: the stage must match and `taskIds.length === attempt`, and the
    submission is unique per course, stage and attempt.
  - The catalog, the 402 response and the course list expose no brief text. Before the pre-test, only the brief
    titles appear in `courseView`.
  - No route outside the module reads the bundle, and nothing serves the `assets/` directory.
- **No cross-org access (IDOR).** `ownedCourse` filters on `orgId` and returns 404 otherwise. The list filters on
  `orgId`. `getOwnedAgent` is used on enrolment. Admin routes are behind `requireAdmin`, which rejects API keys.
- **Held-out checks.**
  - Practice feedback (`feedbackPrompt`, `finalFeedback`) lists only failed **taught** checks plus a count.
  - `courseView` and `reportData` show held-out results only as a percentage and a count.
  - The memory lesson uses taught labels only.
  - Lessons rejection reasons never repeat the pre-test details, and pre-test numbers are stripped.
- **Certificate.**
  - The code has 60 random bits.
  - The HMAC uses a key derived by HKDF from `ENCRYPTION_KEY`, and production refuses an ephemeral key.
  - The signature covers the stored fields plus the snapshot, so editing any of them invalidates it (an existing
    test covers this).
  - Comparison is constant-time, and verify is rate-limited to 30 per minute.
  - No route lets a user write `certificate_*` or the score columns.
- **HTML and PDF injection.**
  - The credential templates and the fallback page escape every field (`esc` covers `& < > " ' \``).
  - The footer CSS string is filtered by an allow-list.
  - HTML responses carry `CSP default-src 'none'`.
  - The PDF is rendered with JavaScript off, offline, and with every request aborted except `data:` and `about:`.
- **Wallet integrity.** Every leg is balanced, the deferred-sum trigger and `FOR UPDATE` locks are in place, and
  platform revenue cannot go negative (which is also the cause of F7).
- **Tester waiver.** It applies only when the master is a **draft** and the org is in `testerOrgIds`, which only
  admins can set (the existing tests check the owner 403). Publishing ends the waiver for new enrolments.
- **Size limits.** The JSON body is capped at 2 MB on a single result and 4 MB on a batch. The per-kind limit is
  checked against the task kind before storage. Course replies are capped at 150K characters (but see F1 on bytes
  vs characters).
