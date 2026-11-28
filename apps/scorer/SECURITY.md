# hue-scorer: isolation design and escape-test report (WP2, 2026-11-28)

Agent-written submissions are **untrusted**. This file records what the sandbox does, what was tested, on which
platforms, and what is **not** verified. Re-run with `node apps/scorer/test/escape.mjs` (add `--json out.json`).

## 1. Design

| Layer | What it does |
|---|---|
| Fresh child per scoring | `node --permission`, one job dir under the OS temp dir, deleted afterwards |
| Env | cleared: only `PATH`, `HOME`/`TMP`/`TEMP`/`TMPDIR` = job dir, `CHROME_PATH` (+ `SystemRoot` on Windows). No DB URL, no `ENCRYPTION_KEY`, no `SCORER_SECRET` |
| fs | read: `masters/<that master>`, `bench` (browser masters), the **exact npm packages** the checker imports plus their dependencies (real paths, only inside a `node_modules` folder, so workspace links like `node_modules/@aix/api -> apps/api` are dropped), `runner.mjs`, `no-net.mjs`, the job dir, the Chrome binary. Never a whole `node_modules` folder. Write: the job dir only |
| Network (Node) | `no-net.mjs` preload stubs `net/tls/http/https/http2/dgram/dns` (name lookups), `fetch`, `WebSocket`, `EventSource`, and the in-process inspector API. `process.binding` is blocked by `--permission`, so the raw bindings can't be reached |
| Processes | no `--allow-child-process` for the 7 text masters. The 5 browser masters and QA get it (Chromium, or `node` for QA) |
| Limits | 60 s (text) / 120 s (browser, QA) wall clock, then the **whole process tree** is killed. On Linux, Playwright starts Chromium detached, so descendants are found through `/proc` ppid links. V8 heap: 256 MB for the checker, 128 MB for QA test runs. **Linux only:** an RSS watchdog on the tree (512 MB text, 1536 MB browser/QA) |
| QA grandchild (agent's test file) | `--permission`, read/write only its own temp dir, no child processes, no-net preload, empty env, 128 MB heap, `--experimental-test-isolation=none`. Only the coverage run adds `--allow-inspector` (Node 24 needs it for `node:test` coverage). The public inspector API is stubbed |
| Chromium (agent HTML/JS) | `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`, `--proxy-server=127.0.0.1:9`, **`--proxy-bypass-list=<-loopback>`** (web-development exempts only its own `127.0.0.1:<port>`), **`--webrtc-ip-handling-policy=disable_non_proxied_udp`** (also for /pdf) and `RTCPeerConnection` removed, background networking off. file:// pages may load **only the submission itself** (plus data:/blob:/about:); web-development pages only their own origin. **All measurements and axe-core run in a CDP isolated world** (bench `launch()`), never in the page's own JS world |
| Worker | separate Render private service. Its only secret is `SCORER_SECRET`. Requests carry an HMAC over timestamp + method + path + body. Rejected (401): a bad or missing signature, skew over 5 min, or a replay |
| Gating | without `SCORER_URL`, the 6 worker-only masters are unavailable. `SCORER_MODE=local` is ignored when `NODE_ENV=production`, and the sandbox itself refuses worker-only masters in production unless called by the worker. qa-testing is always off in production unless `QA_ENABLED=true` (other `MASTERS_DISABLED` values cannot re-enable it). QA refuses to score on Node < 24 |

## 2. Escape tests: results

All probes are harmless. They use canary env vars, canary files in a temp dir the test creates, and a canary HTTP/WS server plus a real scorer server, both on 127.0.0.1. The plan's `fetch('http://example.com')` was replaced by the localhost canary. The Node stub and the Chromium flags are host-independent.

Platforms tested:
- **Windows 11, Node 24.14.1, Chrome**: all sections.
- **Linux (WSL2 Ubuntu), Node 22.23.5 and Node 24.22.3**: all sections **except Chromium**.

| Probe | Text checker child | Browser checker child | QA test file | Agent HTML in Chromium | backend YAML `$ref` |
|---|---|---|---|---|---|
| read `ENCRYPTION_KEY` / `DATABASE_URL` / `SCORER_SECRET` | blocked (unset) | blocked | blocked | n/a | n/a |
| read `../../apps/api/.env` (canary), temp canary, repo-tree canary, other master's dir | blocked `ERR_ACCESS_DENIED` | blocked | blocked (also the job dir and the fixture mutants) | file:// fetch/XHR/iframe read blocked | no canary in results |
| write outside the job dir | blocked | blocked | blocked | n/a | n/a |
| fetch / http / ClientRequest / net.connect / UDP / DNS / WebSocket to the canary | blocked `ERR_SANDBOX_NO_NET` | blocked | blocked | **0 canary hits** (fetch, XHR, img, WS, SSE, beacon, form POST, `localhost`, `[::1]`, hostname) | **0 canary hits** (http, localhost, file://, relative, absolute) |
| 127.0.0.1:<scorer port> | n/a | n/a | n/a | **0 hits** on the scorer (HTTP and WS) | n/a |
| `child_process.spawn` | blocked | **allowed (by design, see 3.1)** | blocked (spawn and execSync) | n/a | n/a |
| worker_threads, process.binding, dlopen, inspector | blocked | blocked | blocked | n/a | n/a |
| `while(true){}` | killed at the limit | killed (tree; a detached grandchild was also killed: 0 survivors on Windows and Linux) | killed by the checker's 15 s run limit | killed by checker timeouts / tree kill | n/a |
| JS heap growth | killed (OOM at 256 MB) | same | killed (OOM at 128 MB) | n/a | n/a |
| **1 GiB `Buffer.alloc` (off-heap)** | **Linux: killed by the watchdog (512 MB). Windows: NOT blocked** | same | **Linux: killed (1536 MB tree cap). Windows: NOT blocked** | not tested | n/a |

Findings fixed while testing:
1. **Loopback from Chromium.** At first Chromium reached `127.0.0.1` services: the canary, and the scorer's port via WebSocket. Chrome exempts loopback from the proxy, and Playwright routes don't see WebSockets. Fixed with `--proxy-bypass-list=<-loopback>`. After the fix: 0 hits in every checker.
2. **Spectral SSRF confirmed.** Run *without* the sandbox, the backend-api checker fetched an external `$ref` from the canary server. In the sandbox it makes 0 requests. backend-api must never be scored outside the sandbox.
3. **Node 22 QA coverage.** Node 22 produces no `node:test` coverage under `--permission` (it has no `--allow-inspector`). QA would have lost 2 checks silently. QA now refuses to score on Node < 24, and the worker runs Node 24.

Strong vs weak through the sandbox (acceptance 1, `node apps/scorer/test/samples.mjs`):
- On Windows, all 13 masters give exactly the same scores as unsandboxed runs. Strong is 100 for every master; weak ranges from 0 to 37.
- On Linux Node 22 and 24, the 7 text masters and QA (Node 24) match as well.

## 3. Residual risks and what is NOT verified

1. **With `--allow-child-process`, the Node permission model can be bypassed.** This applies to the browser checker child and the QA checker child. A process can spawn `node --allow-fs-read=*` or `sh`, and that was confirmed. So for those masters, Node's sandbox protects only the *trusted checker*. Agent code runs elsewhere: in Chromium, or in the QA grandchild, which has no child-process permission. An attacker who escapes Chromium's renderer gets the worker user's full rights. Chromium's own sandbox is normally off on Render (`--no-sandbox`). What remains: the worker holds no DB URL or app secrets (only `SCORER_SECRET`), and outbound traffic depends on Render's network, not on us. This is the accepted risk in BUILD_PLAN C3.
2. **Chromium on Linux / Render is NOT verified.** No Linux Chromium was available here: the download plus system libraries need root. Not verified on Linux:
   - that `npx playwright-core install chromium` works in Render's native runtime without `--with-deps` (missing `libnss3` etc. is possible);
   - the Chromium flags;
   - `/pdf`;
   - the 6 worker masters.

   Before enabling worker masters, check `/health` on the deployed worker (`chromium: true`). If Chromium can't start, the 6 worker-only masters stay unavailable, which is correct, and PDFs fall back to HTML. If Render's native runtime can't run Chromium, the fix is a Docker worker (owner decision).
3. **Memory on Windows.** Off-heap allocations (Buffer/ArrayBuffer) are not capped on Windows; only the time limit applies. This affects dev only. Prod is Linux, where the watchdog works (tested).
4. **The memory watchdog samples every 250 ms.** A very fast burst can briefly exceed the cap before the kill. A 512 MB Render worker can still OOM-restart under a burst: that is a DoS risk, not a data risk. QA runs up to 8 test processes in parallel (checker constant).
5. **The no-net preload is a same-process JS control.** It relies on `--permission` blocking `process.binding`/`internalBinding`, which was tested on Node 22 and 24. A future Node release that exposes a new network API would need adding.
6. **Replay protection** is in memory per worker process (cleared on restart; the 5-minute window still applies).
7. **Checker output reaches the agent.** Taught-check details are shown to the agent as feedback. No canary value appeared in any detail, but checker details are not formally sanitised.

## 4. Recommendation
- The 7 server-safe masters: OK to run on the API host in the sandbox (tested on Linux Node 22, the API's version).
- The 5 browser masters: only on `hue-scorer`, after confirming Chromium starts there (`/health`).
- **qa-testing: keep disabled (`MASTERS_DISABLED=qa-testing`) until the owner has read this report.** It works on Node 24, and the escape tests passed on Windows and Linux. It is still the master where agent code runs directly in Node.

## 5. Hardening after the independent review (tools/master-data/REVIEW_SANDBOX.md, 2026-11-28)

Regression tests: `apps/scorer/test/hardening.test.mjs` (part of `npm test`). Windows 11 / Node 24 / Chrome only; **Linux and Render are not verified.**

| Finding | Fix |
|---|---|
| 1 page JS forges checker results | Hardened pages: `page.evaluate` runs in a CDP isolated world (shared DOM, separate globals/prototypes); axe-core is injected there; frontend-eng's performance observers run there (`addIsolatedInitScript`). `locator.evaluate/evaluateAll/allInnerTexts` resolve the element with Playwright, carry its identity across with a random attribute and **verify** it from Playwright's utility world and from the isolated world; a mismatch is recorded as page interference (error, fault `submission`). `page.$eval/$$eval/evaluateHandle/addScriptTag` are disabled. The page can still change its own DOM/CSS (that is what is measured). |
| 1 game-building | DOM, display and live-region readings are isolated. **The game state (`window.__game` status/score/restart) and the virtual clock counters are page-reported and remain forgeable** by a page written to do so; the only observable cross-check added is that the display must change during the scored playthrough (score-changes). Do not back certificates with game-building. |
| 2 WebRTC UDP | Launch flag above (checkers and /pdf) plus `RTCPeerConnection` removed. Test: 0 UDP packets at a 127.0.0.1 canary with the flag (control without it: packets arrive). |
| 3 fs allow-list / Spectral | Package-closure allow-list (above). Spectral uses a resolver with **no** scheme handlers: every external `$ref` is the same invalid-ref error whether the target exists or not. A Spectral crash is an error, not a score. |
| 4 file:// | `routeSubmissionOnly`: other local files (scripts, images, iframes, top-level navigation) are aborted. |
| 5 local mode in prod | Ignored in production (client) and refused in the sandbox (defence in depth). |
| 6 memory | Tree RSS cap: text 224 MB, browser/QA 1536 MB, never above 44% / 70% of the host (cgroup limit via `process.constrainedMemory()`): 224 / 358 MB on a 512 MB instance. Text heap 128 MB. API: one scoring at a time, at most 4 waiting. Browser checkers and QA use 2/4/8 parallel pages/processes by cap (`HUE_BROWSER_POOL`, QA `opts.concurrency`). **Whether frontend-eng/web-development fit 358 MB with Chromium on Linux is unverified**; if they hit the cap, use a larger hue-scorer plan or set `SCORER_BROWSER_RSS_MB`. |
| 7 harness failure = low score | Browser exit, page crash, page unresponsive for 15 s (evaluation timeout and a 3 s heartbeat), axe failure and launch failure are recorded; `assertHarnessOk` throws and `runner.mjs` refuses to turn such a run into a score. web-development: deadline/launch failure is an error. frontend-eng no longer swallows interaction harness errors; game-building: goto retried once (20 s), 100 s overall deadline. |
| 8 QA mutants | **Not fixed, qa-testing stays disabled.** Hiding `subject.mjs` from the fs would not be enough: a test can hash `Function.prototype.toString()` of the imported exports (or compare error stack positions) and kill every mutant without testing behaviour. No robust fix found; a static ban on fs/toString is bypassable. |
| 9 queue | Worker: `SCORER_MAX_QUEUE` (default 2) waiting jobs, then HTTP 503 (fault `platform`); a closed request drops a queued job or kills the running sandbox. API: bounded local queue (above). The API's shared job queue (`apps/api/src/jobs/queue.ts`) is not changed here. |
| 10 MASTERS_DISABLED | See Gating. |
| 11 leftovers | `hue-score-*` dirs older than 10 min are swept at worker start and on the first scoring per process. Linux: the child runs under `timeout -s KILL <limit+10>` so it dies even if the parent does (Chromium follows when its DevTools pipe closes; unverified on Render). |

**fault** on every error: `submission` only with evidence about the content: oversize or non-string content, a checker error tagged by the checker, a page that hung or crashed (recorded by the harness, also read from `<jobdir>/harness.json` after a time-limit kill), or a memory-cap kill where one Chromium renderer / QA test process alone held over half the cap (Linux). Everything else (time limit without such evidence, checker bugs, no Chromium, busy, abandoned, disabled) is `platform`. A renderer crash on a host that is simply too small would be (wrongly) blamed on the submission.
