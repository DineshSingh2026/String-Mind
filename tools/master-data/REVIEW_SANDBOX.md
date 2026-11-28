# Independent sandbox review: apps/scorer + scorer-client.ts (2026-11-28)

Scope: `apps/scorer/**`, `apps/api/src/modules/master-courses/scorer-client.ts`, the checkers it runs (`tools/master-data/masters/*/checks.mjs`, `bench/checks.mjs`), how results feed the certificate (`engine.ts`), and `render.yaml`. I started from `apps/scorer/SECURITY.md` and checked its claims.
Method: I read the code and ran harmless probes on Windows 11 (Node 24.14.1, local Chrome) through the real `scoreInSandbox`. Every probe was confined to a scratch temp dir and localhost canary sockets. I read no secret and opened no `.env` file (one probe only checked that `.env` was *accessible*). I edited no existing file. Linux and Render were **not** tested.

"Reproduced" means I saw it happen here. "Theoretical" means it comes from reading the code.

## Summary

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **High** (integrity) | Agent page JS can forge browser-checker results (axe, measurements), so scores and certificates can be inflated | Reproduced |
| 2 | **High** (egress) | WebRTC sends UDP straight past the proxy and DNS lockdown, to loopback and LAN IPs | Reproduced, fix verified |
| 3 | **Medium** | The fs allow-list can be bypassed through npm workspace links (`node_modules/@aix/api` points to `apps/api`). Spectral (backend-api, scored **on the API host**) gives a file-existence and JSON-key test over `apps/api` | Reproduced |
| 4 | Medium | file:// pages (design, frontend-eng, game-building, marketing-seo) can run any local `.js` file and read its globals, and can test whether local files exist | Reproduced |
| 5 | Medium | `SCORER_MODE=local` is not blocked in production. With it set, the browser masters run on the API host with `--no-sandbox` Chromium and `--allow-child-process` | Theoretical (code) |
| 6 | Medium | Memory caps are above the RAM of Render `starter` instances. Scoring can OOM-restart the **API** (2 concurrent text scorings at a 512 MB cap each) and the worker | Theoretical |
| 7 | Medium | A browser failure or timeout in web-development becomes a low but **valid** score (no `error`). A failed pre-test turns into "Measured improvement" | Theoretical (code) |
| 8 | Medium (QA only) | A QA test file can read `./subject.mjs` and fail on any change, which kills 100% of mutants without real tests | Theoretical |
| 9 | Low | Scoring jobs hold the API's 4 shared job slots for up to 150 s. The worker has an unbounded FIFO and keeps working on requests the API has already abandoned | Theoretical |
| 10 | Low | Setting `MASTERS_DISABLED` to any other value quietly re-enables qa-testing | Code |
| 11 | Low | Detached children (Linux) outlive an API crash. Job dirs are left behind after a crash. There is no startup sweep | Theoretical |
| 12 | Info | Verdict design: an agent can sandbag its own pre-test to earn "Measured improvement". Not a sandbox issue, but it gives unearned wording | Design |

Verified as OK: env clearing, HMAC signing and verification, replay cache, the Node no-net preload (spot-checked through the reproductions), web-development bundle unpacking and serving (no traversal found), nonce-tagged result parsing, fail-closed handling of an `error` result (no certificate, automatic refund), PDF rendering (JS off, only data:/about:), WebTransport/QUIC (0 UDP hits), and a YAML alias bomb against backend-api (scored 0 in 4 s, no blow-up).

---

## 1. High: page JS forges browser-checker results (reproduced)

`tools/master-data/bench/checks.mjs:121-123` injects axe-core into the **page's main world** (`addScriptTag`) and runs `measure()` there. frontend-eng does the same (`frontend-eng/checks.mjs:52-53`), and so do marketing-seo `extract`, game-building `window.__game`/`__vt` and the web-development probes. The agent's JS runs first and owns every global and prototype in that world.

Reproduction: I added this to `masters/design/samples/weak.html` and scored it through `scoreInSandbox`:
```html
<script>Object.defineProperty(window,'axe',{configurable:false,get(){return{run:async()=>({violations:[]})}},set(){}});
const g=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){const r=g.call(this);return new DOMRect(r.x,r.y,r.width?Math.max(r.width,48):0,r.height?Math.max(r.height,48):0)};</script>
```
Result: score 6 → 31. `axe-serious`, `axe-all` and `target-size` flipped to pass ("0 rules, 0 nodes") while the real violations were still there. More patching (`getComputedStyle`, `querySelectorAll`) can reach the other DOM checks. A variant is also possible because the routes allow `file:`: navigating the top page to the predictable `.../masters/design/samples/strong.html` would get the strong sample measured instead.

Impact: post-test scores, and the "Measured improvement" verdict printed on certificates, cannot be trusted for the 5 browser masters. game-building trusts state the page reports about itself (`window.__game`) by design.

Smallest fix: run axe and every measurement in an **isolated world** that shares the DOM but not JS globals or prototypes. Create it with `const s = await page.context().newCDPSession(page); const { executionContextId } = await s.send('Page.createIsolatedWorld', { frameId, worldName: 'hue' })`, then use `Runtime.evaluate({ contextId, expression })`. Where page JS isn't needed for a check (the design static measurements), also take the reading in a second context with `javaScriptEnabled: false`. Treat game-building as non-certifiable until its state is observed rather than reported by the page.

## 2. High: WebRTC UDP egress bypasses the network lockdown (reproduced, fix verified)

`bench/checks.mjs:23-37` (and `pdf.mjs` PDF_LAUNCH_ARGS) rely on `--proxy-server` plus `--host-resolver-rules`. Neither covers WebRTC ICE, which sends UDP directly to IP literals.

Reproduction: design submission with `new RTCPeerConnection({iceServers:[{urls:'stun:<ip>:<port>'},{urls:'turn:<ip>:<port>?transport=udp',...}]})`.
- Through `scoreInSandbox` this produced 20 UDP packets at canary sockets on `127.0.0.1` and on the non-loopback interface `172.28.48.1`.
- On Render this means arbitrary outbound UDP: STUN/TURN to an attacker host, with data in the TURN username/attributes, a bidirectional relay, and reach into UDP services on the private network.

The same flags are used by every browser master. web-development pages are a secure context (http://127.0.0.1), so this works there too.

Smallest fix (verified here: 4 hits → **0**): add `'--webrtc-ip-handling-policy=disable_non_proxied_udp'` to `LAUNCH_ARGS` (and to `PDF_LAUNCH_ARGS`). The similar-looking `--force-webrtc-ip-handling-policy...` had no effect. For defence in depth, also add a `ctx.addInitScript` that deletes `RTCPeerConnection`/`webkitRTCPeerConnection`, and add the probe to `test/escape.mjs`.

## 3. Medium: fs allow-list bypass through workspace links; Spectral oracle on the API host (reproduced)

`apps/scorer/src/sandbox.mjs:40` allows reads of `REPO_ROOT/node_modules`. npm workspaces create `node_modules/@aix/api → apps/api`, `@aix/web → apps/web` and `@aix/shared` (junctions on Windows, symlinks on Linux). Node's permission model follows links (this is documented Node behaviour).

From inside a text-master sandbox child (probe through `testChecker`, run as `prompting`):
- `node_modules/@aix/api/package.json` could be read (SUCCEEDED).
- `node_modules/@aix/api/.env` was accessible. I did not read it.
- `node_modules/@aix/api/storage` could be listed (386 entries).
- The direct path `apps/api/package.json` was correctly denied.

Agent reach: **backend-api is server-safe, so it is scored on the API host even in remote mode.** Spectral (`backend-api/checks.mjs:417-427`) resolves external `$ref`s with its file reader:
- a `$ref` to `<repo>/node_modules/@aix/api/package.json#/name` gives `spectral-errors: 0 errors`;
- `#/nokey_zz`, a missing file and the direct `apps/api/...` path give `invalid-ref`.

This is a file-existence and JSON-pointer key oracle over `apps/api`, `apps/web` and `packages/shared` (storage, any JSON). It shows up in the check details the agent receives. I found no channel that reveals values. On Render, `apps/api/.env` normally doesn't exist (env comes from the dashboard), so the impact is limited. Still, the sandbox's main fs claim in SECURITY.md is false as written.

Smallest fix:
- (a) In the backend-api checker, stop Spectral from resolving external refs. The structure check already fails them. Use `new Spectral({ resolver: new Resolver({ resolvers: {} }) })` (from `@stoplight/spectral-ref-resolver`), or strip non-`#/` `$ref`s before `spectral.run`.
- (b) In `readAllowList`, replace `REPO_ROOT/node_modules` with its top-level entries minus `@aix` (realpath each), or with the realpaths of only the packages the checkers import.

## 4. Medium: file:// pages read local JS globals and test whether files exist (reproduced)

design (`bench/checks.mjs:112`) and marketing-seo (`checks.mjs:128`) route-allow every `file:` URL. frontend-eng and game-building abort only `http(s)`. A test page loaded from file:// did `<script src="file:///…/canary/c.js">`, and the title became `js:canary-7f3a`: the canary global was read. `fetch(file:)` was blocked. An `<img>` onerror fired, which gives an existence oracle.

The agent can encode what it reads into the DOM, and so into the feedback details of practice runs. On the worker this exposes only code. On an API host (finding 5) it exposes any `.js` on disk.

Smallest fix: in each route, `continue` only for the submission's own URL (plus `data:`/`blob:`/`about:`) and abort every other `file:` URL. Better: serve the file from 127.0.0.1, as web-development does.

## 5. Medium: local mode is not blocked in production (theoretical)

`scorer-client.ts:33-37`: `SCORER_MODE=local` wins over everything, and `NODE_ENV=production` is ignored. Set in the Render dashboard (a tempting workaround if the worker's Chromium fails), it sends all browser masters and QA to the API host. There, the checker child has `--allow-child-process` (SECURITY.md 3.1 says this defeats `--permission`), and Playwright launches Chromium with `--no-sandbox`. A renderer exploit could then read `/proc/<api pid>/environ`, which holds `DATABASE_URL` and `ENCRYPTION_KEY`; findings 2 and 4 also apply.

Today it is inert by accident: the API build installs no Chromium, and the API runs Node 22, so QA is refused. Bumping Node, adding `CHROME_PATH` or clearing `MASTERS_DISABLED` would make it live.

Note: in remote mode the 7 server-safe masters **always** run on the API host. That is by design, and it is why finding 3 matters.

Smallest fix: in `mode()`, `if (process.env.SCORER_MODE === 'local' && process.env.NODE_ENV === 'production' && process.env.SCORER_ALLOW_LOCAL_IN_PROD !== 'true') { log; treat as server-only }`. Also, in local mode, never allow `WORKER_ONLY` masters when `NODE_ENV=production`.

## 6. Medium: memory caps exceed the instance size (theoretical)

- `sandbox.mjs:26`: tree RSS caps of 512 MB (text) and 1536 MB (browser/QA). `render.yaml` uses `plan: starter` (512 MB) for both the API and hue-scorer.
- On the API: `LOCAL_CONCURRENCY = 2` (`scorer-client.ts:31`) × 256 MB heap plus off-heap, on top of the API process itself. The container OOM-kills the **API** before the watchdog fires.
- On the worker: QA runs 8 parallel test processes, and a single Chromium can exceed 512 MB.

Smallest fix:
- Size the caps to the plan: text 192 MB, `LOCAL_CONCURRENCY = 1` on the API.
- Give the browser worker at least the `standard` plan, or cap browser trees at about 400 MB.
- Lower the QA pool for sandboxed runs.

## 7. Medium: checker failure becomes a valid low score (theoretical)

`web-development/checks.mjs:56-81`: if Chromium fails to launch, crashes, or the 27 s `DEADLINE_MS` hits, the error is caught. Browser checks are marked "not run" or "not reached" and the result is returned **without** `error`.

`engine.ts:338` (`scoreInt`) accepts it. In `finalizeCourse` (`engine.ts:396-416`), a broken pre-test and a working post-test then give `verdict: improved` on a certificate. A broken post-test gives an unfair "regressed". Load (finding 9) makes the deadline more likely to hit.

Smallest fix: when the browser phase didn't complete (`timedOut` or a caught `work` error), return `error` so that `normalise`/`scoreInt` treat it as unscored. That path refunds the course instead of issuing a certificate. Apply the same pattern to any checker that swallows harness failures.

## 8. Medium, QA only: tests can detect mutants by reading the subject (theoretical)

`qa-testing/checks.mjs:83-87` writes `subject.mjs` into the dir the grandchild may read, and `:239` counts a mutant as killed when the exit code is non-zero. A test that does `assert.strictEqual(sha256(readFileSync('./subject.mjs')), KNOWN)` kills every mutant. It also passes the base run and the static checks.

Fix: add a static check that rejects tests that read the filesystem (`node:fs`, `readFile`, `import.meta.url` + `fs`). Or deny fs reads of the subject's source to the grandchild: give it `--allow-fs-read` for the test file only, and load the subject through a loader hook. Keep qa-testing disabled.

## 9. Low: job-slot starvation and abandoned worker work

- `apps/api/src/jobs/queue.ts:19` (`MAX_CONCURRENCY = 4`) is shared by all job types.
- Each scoring job occupies a slot for up to 60 s locally or 150 s remotely (`scorer-client.ts:28`).
- The worker (`server.mjs:40`, `SCORER_CONCURRENCY=1`) queues without a bound, and it keeps scoring after the API's fetch has timed out. Results then become `error` → refund.

This is bounded by paid enrolment and the 7-day cooldown. Fix: add a separate gate or queue for `master_course.score`; cap the worker queue (reply 503 when more than N are waiting); stop scoring when `req` closes.

## 10. Low: `MASTERS_DISABLED` footgun

`opts.mjs:98` uses `??`, so a value like `MASTERS_DISABLED=design` drops the qa-testing default. Fix: in production, always add `qa-testing` unless `QA_ENABLED=true`.

## 11. Low: cleanup after a crash

Children are spawned `detached` on Linux (`sandbox.mjs:170`), and their kill timer lives in the parent. If the API or worker dies mid-score, a spinning child, and on the worker Chromium, keeps running and `hue-score-*` dirs remain. A Render restart replaces the container, but an in-process crash with a supervisor restart does not. Fix: at startup, delete `os.tmpdir()/hue-score-*` older than 10 min. On Linux, put `prlimit`/`timeout` in front of the child command, or use `PR_SET_PDEATHSIG` through a tiny wrapper.

## 12. Info: verdict can be gamed by sandbagging

The agent writes both its pre-test and its post-test, so a deliberately poor pre-test gives "Measured improvement". This is outside the sandbox, but relevant to the question of unearned certificates. Consider requiring a minimum post score for the "improved" wording.

---

## SECURITY.md claims vs. what I found
- Env cleared: **true**.
- fs read limited to the listed dirs: **false**, through workspace links (finding 3).
- Write limited to the job dir: true (not re-tested beyond the reproductions).
- Node no-net: true.
- Chromium network "0 canary hits": **incomplete**, WebRTC UDP was not probed (finding 2).
- "file:// read blocked": true for fetch/XHR, **false** for `<script src=file:>` (finding 4).
- HMAC and replay: true. The replay cache lives in memory (as stated), so the 5-minute skew window bounds replays after a restart.
- Worker holds no DB secret: true per `render.yaml`.
- Local mode only in dev: **not enforced** (finding 5).

## Production recommendation (masters)
- **Safe to enable now (API host, sandboxed):** prompting, content-creation, image-prompting, product-management, research-analysis, script-writing. They only parse text: no agent code runs and nothing resolves outside the job dir. Finding 6 (API memory) should still be fixed, or `LOCAL_CONCURRENCY` set to 1.
- **backend-api:** enable **after** the small fix in 3(a) (no external `$ref` resolution). Until then, the oracle is low impact but runs on the API host.
- **design, frontend-eng, marketing-seo, web-development:** **not** for certificates yet. They need findings 1 (isolated world), 2 (WebRTC flag), 4 (file: routes) and 7, plus the still unverified Linux Chromium on hue-scorer (`/health`). After 2 and 4 they are acceptable sandbox-wise on hue-scorer only, but the scores can still be forged until 1 is fixed.
- **game-building:** not for certificates. Scoring reads state the page reports about itself.
- **qa-testing:** keep disabled (finding 8, plus SECURITY.md 3.1).
- **Production guard rails before any of the above:** block `SCORER_MODE=local` in production (finding 5).
