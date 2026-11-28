// Regression tests for tools/master-data/REVIEW_SANDBOX.md (findings 1-11) and for the `fault` classification.
// Harmless probes only: canary files and folders in temp dirs this file creates (and removes), canary sockets on
// 127.0.0.1, and existence checks (never reads) of the repo's node_modules/@aix link. Browser tests need Chromium
// (local Chrome on Windows, CHROME_PATH elsewhere) and are skipped without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import dgram from 'node:dgram';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { scoreInSandbox, createGate, readAllowList, packageClosure, treeCapMb, workerPool, memoryFault, sweepStaleJobDirs, qaSandboxOpts, JOB_PREFIX } from '../src/sandbox.mjs';
import { disabledMasters, MASTERS_DIR, MASTER_DATA, REPO_ROOT, MASTER_IDS, usesBrowser } from '../src/opts.mjs';
import { createScorerServer } from '../src/server.mjs';
import { signedHeaders } from '../src/hmac.mjs';
import { resolveChrome, loadPlaywright } from '../src/chrome.mjs';
import { PDF_LAUNCH_ARGS } from '../src/pdf.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.join(HERE, 'fixtures', 'hardening-checker.mjs');
const CLIENT = pathToFileURL(path.resolve(HERE, '..', '..', 'api', 'src', 'modules', 'master-courses', 'scorer-client.ts')).href;
const chrome = resolveChrome();
const noChrome = chrome ? false : 'no Chromium on this host';
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hue-hardening-')));
const jobRoot = path.join(tmp, 'jobs');
fs.mkdirSync(jobRoot);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const probeRun = (cfg, extra = {}) => scoreInSandbox({ masterId: 'prompting', content: JSON.stringify(cfg), jobRoot, testChecker: PROBE, timeoutMs: 30_000, ...extra });
function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) { saved[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  return Promise.resolve().then(fn).finally(() => { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
}
const bench = () => import(pathToFileURL(path.join(MASTER_DATA, 'bench', 'checks.mjs')).href);
const sample = (id, k) => { const dir = path.join(MASTERS_DIR, id, 'samples'); return fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(k + '.'))), 'utf8'); };
const vector = (r) => r.checks.map((c) => `${c.id}:${c.pass}`).join(' ');

/* ---------------------------------------------------------------- finding 5: local mode in production */
test('5: SCORER_MODE=local is ignored in production; the API host refuses worker-only masters', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  await withEnv({ SCORER_MODE: 'local', SCORER_URL: undefined, NODE_ENV: 'production', MASTERS_DISABLED: undefined, QA_ENABLED: undefined }, async () => {
    const s = await client.scorerStatus();
    assert.equal(s.mode, 'server-only');
    for (const id of ['design', 'frontend-eng', 'game-building', 'marketing-seo', 'web-development', 'qa-testing']) assert.equal(s.available[id], false, id);
    const r = await client.scoreSubmission({ masterId: 'design', brief: null, content: '<html></html>' });
    assert.match(r.error, /unavailable/);
    assert.equal(r.fault, 'platform');
  });
  await withEnv({ SCORER_MODE: 'local', NODE_ENV: 'development' }, async () => assert.equal((await client.scorerStatus()).mode, 'local'));
  // defence in depth inside the sandbox itself: production + worker-only master + not the worker -> refused
  await withEnv({ NODE_ENV: 'production' }, async () => {
    const r = await scoreInSandbox({ masterId: 'design', content: '<html></html>', chromePath: chrome || 'x', jobRoot });
    assert.match(r.error, /scorer worker/);
    assert.equal(r.fault, 'platform');
    const w = await scoreInSandbox({ masterId: 'design', content: '<html></html>', chromePath: null, jobRoot, workerHost: true });
    assert.match(w.error, /no Chromium/, 'the worker itself passes the guard');
  });
});

/* ---------------------------------------------------------------- findings 8 + 10: qa-testing stays off */
test('8/10: qa-testing is always disabled in production unless QA_ENABLED=true', () => {
  assert.ok(disabledMasters({ NODE_ENV: 'production' }).has('qa-testing'));
  assert.ok(disabledMasters({ NODE_ENV: 'production', MASTERS_DISABLED: 'design' }).has('qa-testing'), 'another list does not re-enable QA');
  assert.ok(disabledMasters({ NODE_ENV: 'production', MASTERS_DISABLED: 'design' }).has('design'));
  assert.ok(disabledMasters({ NODE_ENV: 'production', MASTERS_DISABLED: '' }).has('qa-testing'), 'an empty list does not re-enable QA');
  assert.ok(!disabledMasters({ NODE_ENV: 'production', QA_ENABLED: 'true' }).has('qa-testing'));
  assert.ok(!disabledMasters({ NODE_ENV: 'development' }).has('qa-testing'));
});

/* ---------------------------------------------------------------- finding 3b: fs allow-list */
test('3b: packageClosure follows dependencies and drops workspace links', () => {
  const root = path.join(tmp, 'pkgs');
  const nm = path.join(root, 'app', 'node_modules');
  const mk = (dir, pj) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pj)); };
  mk(path.join(nm, 'a'), { name: 'a', dependencies: { b: '*', '@ws/linked': '*' } });
  mk(path.join(nm, 'b'), { name: 'b' });
  mk(path.join(root, 'workspace'), { name: '@ws/linked' }); // stands in for apps/api
  fs.mkdirSync(path.join(nm, '@ws'), { recursive: true });
  fs.symlinkSync(path.join(root, 'workspace'), path.join(nm, '@ws', 'linked'), 'junction');
  fs.mkdirSync(path.join(root, 'app', 'src'), { recursive: true });
  const { dirs, rejected } = packageClosure(['a'], [path.join(root, 'app', 'src')]);
  assert.deepEqual(dirs.map((d) => path.basename(d)).sort(), ['a', 'b']);
  assert.deepEqual(rejected, [fs.realpathSync.native(path.join(root, 'workspace'))]);
});

test('3b: no master may read a whole node_modules folder, a workspace link or apps/', () => {
  const job = path.join(tmp, 'job-x');
  const banned = [path.join(REPO_ROOT, 'node_modules'), path.join(MASTER_DATA, 'node_modules'), path.join(REPO_ROOT, 'apps', 'api')];
  for (const id of MASTER_IDS) {
    const list = readAllowList(id, job, chrome);
    for (const b of banned) assert.ok(!list.includes(b), `${id} allows ${b}`);
    for (const p of list) {
      const inside = [path.join(MASTERS_DIR, id), path.join(MASTER_DATA, 'bench'), path.join(REPO_ROOT, 'apps', 'scorer', 'src'), job].some((r) => p === r || p.startsWith(r + path.sep));
      assert.ok(inside || p === chrome || p.includes(`${path.sep}node_modules${path.sep}`), `${id}: unexpected allow-list entry ${p}`);
      assert.ok(!p.startsWith(path.join(REPO_ROOT, 'apps', 'api')) && !p.startsWith(path.join(REPO_ROOT, 'apps', 'web')), `${id}: ${p}`);
    }
  }
});

test('3b: the checker child cannot even test for the workspace links in the repo node_modules', async () => {
  const outside = path.join(tmp, 'outside-canary');
  fs.mkdirSync(outside);
  const paths = [path.join(REPO_ROOT, 'node_modules'), path.join(REPO_ROOT, 'node_modules', '@aix'), path.join(MASTER_DATA, 'node_modules'), outside];
  for (const masterId of ['prompting', 'backend-api']) {
    const r = await probeRun({ mode: 'access', paths }, { masterId });
    assert.ok(!r.error, r.error);
    for (const c of r.checks) assert.ok(c.pass, `${masterId}: ${c.label} -> ${c.detail}`);
  }
});

test('3b: every module the backend-api and design checkers load is inside their allow-list', () => {
  const hooks = path.join(tmp, 'log-hooks.mjs');
  fs.writeFileSync(hooks, `import { registerHooks } from 'node:module'; import fs from 'node:fs';
registerHooks({ load(url, ctx, next) { if (url.startsWith('file:')) fs.appendFileSync(process.env.HUE_LOG, url + '\\n'); return next(url, ctx); } });`);
  for (const id of ['backend-api', 'design']) {
    const log = path.join(tmp, `loaded-${id}.txt`);
    const script = id === 'backend-api'
      ? `const m = await import(${JSON.stringify(pathToFileURL(path.join(MASTERS_DIR, id, 'checks.mjs')).href)}); await m.scoreFile(${JSON.stringify(path.join(MASTERS_DIR, id, 'samples', 'strong.yaml'))});`
      : `await import(${JSON.stringify(pathToFileURL(path.join(MASTERS_DIR, id, 'checks.mjs')).href)});`;
    const p = spawnSync(process.execPath, ['--import', pathToFileURL(hooks).href, '--input-type=module', '-e', script], { env: { ...process.env, HUE_LOG: log }, encoding: 'utf8', timeout: 120_000 });
    assert.equal(p.status, 0, p.stderr);
    const allow = readAllowList(id, path.join(tmp, 'job-y'), null).map((r) => { try { return fs.realpathSync.native(r); } catch { return r; } });
    // optional native accelerators that playwright-core's bundled ws requires inside try/catch: denying them is harmless
    const OPTIONAL = /[\\/]node_modules[\\/](bufferutil|utf-8-validate|node-gyp-build)[\\/]/;
    const loaded = [...new Set(fs.readFileSync(log, 'utf8').split('\n').filter(Boolean))].map((u) => fs.realpathSync.native(fileURLToPath(u))).filter((f) => !OPTIONAL.test(f));
    assert.ok(loaded.length > 3, 'hook logged nothing');
    const outside = loaded.filter((f) => !allow.some((r) => f === r || f.startsWith(r + path.sep)));
    assert.deepEqual(outside, [], `${id} loads files outside its allow-list`);
  }
});

/* ---------------------------------------------------------------- finding 3a: Spectral external $ref */
test('3a: backend-api gives the same result for an external $ref whether the target exists or not', async () => {
  const be = await import(pathToFileURL(path.join(MASTERS_DIR, 'backend-api', 'checks.mjs')).href);
  const dir = path.join(tmp, 'refs');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'canary.json'), JSON.stringify({ name: 'canary-value', nested: { k: 1 } }));
  const base = sample('backend-api', 'strong');
  const target = (f, ptr) => pathToFileURL(path.join(dir, f)).href + ptr;
  const variants = { exists: target('canary.json', '#/name'), existsKey: target('canary.json', '#/nested'), missingKey: target('canary.json', '#/nokey'), missing: target('nope.json', '#/name') };
  const out = {};
  for (const [k, ref] of Object.entries(variants)) {
    const f = path.join(dir, `${k}.yaml`);
    // the probe sits in components/schemas so Spectral resolves it
    fs.writeFileSync(f, base.replace(/^components:\s*$/m, `components:\n  x-probe-holder: {}`).replace(/^(\s*)schemas:\s*$/m, `$1schemas:\n$1  Probe:\n$1    $ref: "${ref}"`));
    const r = await be.scoreFile(f);
    out[k] = r.checks.map((c) => `${c.id}:${c.pass}:${String(c.detail).split(ref).join('<ref>')}`).join('\n');
  }
  assert.ok(out.exists.includes('spectral'), 'spectral checks ran');
  for (const k of ['existsKey', 'missingKey', 'missing']) assert.equal(out[k], out.exists, `${k} differs from exists: the ref target is observable`);
});

/* ---------------------------------------------------------------- finding 6: memory */
test('6: memory caps fit the host; parallelism follows the cap; memory-kill fault', () => {
  assert.equal(treeCapMb('text', {}, 512), 224);
  assert.equal(treeCapMb('worker', {}, 512), 358);
  assert.equal(treeCapMb('text', {}, 16_000), 224);
  assert.equal(treeCapMb('worker', {}, 16_000), 1536);
  assert.equal(treeCapMb('worker', { SCORER_BROWSER_RSS_MB: '400' }, 16_000), 400);
  assert.equal(treeCapMb('worker', { SCORER_BROWSER_RSS_MB: '4000' }, 2048), 1433, 'env cannot exceed the host share');
  assert.equal(workerPool(358), 2);
  assert.equal(workerPool(1536), 8);
  assert.equal(qaSandboxOpts(358).concurrency, 2);
  const rows = [{ pid: 1, rssKb: 300 * 1024 }, { pid: 2, rssKb: 40 * 1024 }];
  assert.equal(memoryFault(rows, 358, (r) => (r.pid === 1 ? 'chrome --type=renderer --x' : 'node runner.mjs')), 'submission');
  assert.equal(memoryFault(rows, 358, (r) => (r.pid === 1 ? 'chrome --type=gpu-process' : 'node')), 'platform');
  assert.equal(memoryFault([{ pid: 1, rssKb: 150 * 1024 }, { pid: 2, rssKb: 150 * 1024 }], 224, () => 'node /tmp/qa-master-x/subject.test.mjs'), 'submission');
  assert.equal(memoryFault([{ pid: 1, rssKb: 100 * 1024 }, { pid: 2, rssKb: 100 * 1024 }, { pid: 3, rssKb: 100 * 1024 }], 224, () => '--type=renderer'), 'platform', 'no single agent process dominates');
});

test('6: the API host scores one at a time, with a bounded queue', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  assert.equal(client.LOCAL_CONCURRENCY, 1);
  assert.ok(client.LOCAL_MAX_QUEUE >= 1 && client.LOCAL_MAX_QUEUE <= 8);
});

test('6: the sandbox tells the checker how many parallel pages it may use', async () => {
  const r = await probeRun({ mode: 'env' });
  const d = JSON.parse(r.checks[0].detail);
  assert.equal(d.pool, String(workerPool(treeCapMb('text'))));
  assert.equal(d.harnessFile, true);
});

/* ---------------------------------------------------------------- finding 9: queue bounds and abandoned work */
test('9: gate rejects beyond maxQueue and drops abandoned queued jobs', async () => {
  const gate = createGate(1, { maxQueue: 1 });
  let release; const running = gate(() => new Promise((r) => { release = r; }));
  const ac = new AbortController();
  const queued = gate(() => 'never', { signal: ac.signal });
  await assert.rejects(gate(() => 'x'), (e) => e.code === 'BUSY');
  ac.abort();
  await assert.rejects(queued, (e) => e.code === 'ABORTED');
  assert.deepEqual(gate.stats(), { active: 1, waiting: 0 });
  release('done');
  assert.equal(await running, 'done');
});

test('9: the worker answers 503 when its queue is full and stops a job whose request was closed', async () => {
  const secret = crypto.randomBytes(32).toString('hex');
  let aborted = false; let started = 0;
  const score = ({ signal }) => new Promise((resolve) => { started++; signal.addEventListener('abort', () => { aborted = true; resolve({ score: 0, checks: [], ms: 0 }); }); });
  const server = createScorerServer({ secret, chromePath: null, disabled: new Set(), concurrency: 1, maxQueue: 0, score });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const post = (signal) => { const body = JSON.stringify({ masterId: 'prompting', brief: null, content: 'x' }); return fetch(`http://127.0.0.1:${port}/score`, { method: 'POST', headers: { 'content-type': 'application/json', ...signedHeaders(secret, 'POST', '/score', body) }, body, signal }); };
  try {
    const ac = new AbortController();
    const first = post(ac.signal).catch((e) => e);
    while (!started) await new Promise((r) => setTimeout(r, 20));
    const second = await post();
    assert.equal(second.status, 503);
    assert.equal((await second.json()).fault, 'platform');
    ac.abort();
    await first;
    for (let i = 0; i < 50 && !aborted; i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(aborted, 'the running job saw the abort');
  } finally { server.closeAllConnections(); server.close(); }
});

test('9: an abandoned request kills the running sandbox child', async () => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 1500);
  const t0 = Date.now();
  const r = await probeRun({ mode: 'loop' }, { signal: ac.signal });
  assert.match(r.error, /abandoned/);
  assert.equal(r.fault, 'platform');
  assert.ok(Date.now() - t0 < 15_000);
});

/* ---------------------------------------------------------------- finding 11: leftovers */
test('11: start-up sweep removes only stale hue-score-* dirs', () => {
  const root = path.join(tmp, 'sweep');
  for (const n of [`${JOB_PREFIX}old`, `${JOB_PREFIX}new`, 'other-old']) fs.mkdirSync(path.join(root, n), { recursive: true });
  fs.writeFileSync(path.join(root, `${JOB_PREFIX}old`, 'submission.html'), 'x');
  const old = (Date.now() - 60 * 60_000) / 1000;
  fs.utimesSync(path.join(root, `${JOB_PREFIX}old`), old, old);
  fs.utimesSync(path.join(root, 'other-old'), old, old);
  assert.equal(sweepStaleJobDirs(root), 1);
  assert.deepEqual(fs.readdirSync(root).sort(), [`${JOB_PREFIX}new`, 'other-old']);
});

/* ---------------------------------------------------------------- fault classification */
test('fault: oversize and non-string content are the submission\'s; checker bugs and plain time limits are the platform\'s', async () => {
  const big = await scoreInSandbox({ masterId: 'prompting', content: 'x'.repeat(400_001), jobRoot });
  assert.equal(big.fault, 'submission');
  const bad = await scoreInSandbox({ masterId: 'prompting', content: 42, jobRoot });
  assert.equal(bad.fault, 'submission');
  const unknown = await scoreInSandbox({ masterId: 'nope', content: 'x', jobRoot });
  assert.equal(unknown.fault, 'platform');
  const bug = await probeRun({ mode: 'throw' });
  assert.match(bug.error, /simulated checker bug/);
  assert.equal(bug.fault, 'platform');
  const crash = await probeRun({ mode: 'throw-submission' });
  assert.equal(crash.fault, 'submission');
  const loop = await probeRun({ mode: 'loop' }, { timeoutMs: 3000 });
  assert.match(loop.error, /time limit/);
  assert.equal(loop.fault, 'platform', 'no evidence the content caused it');
  const hung = await probeRun({ mode: 'marker-loop' }, { timeoutMs: 3000 });
  assert.match(hung.error, /time limit .*did not respond/);
  assert.equal(hung.fault, 'submission', 'the harness saw the page hang');
  const ok = await probeRun({ mode: 'ok' });
  assert.ok(!ok.error && ok.fault === undefined);
});

test('7: a recorded harness problem turns a returned score into an error (runner safety net)', async () => {
  const p = await probeRun({ mode: 'harness', fault: 'platform' });
  assert.match(p.error, /harness problem/);
  assert.equal(p.fault, 'platform');
  assert.equal(p.total, 0);
  const s = await probeRun({ mode: 'harness', fault: 'submission' });
  assert.equal(s.fault, 'submission');
});

test('fault: the API client keeps the worker\'s fault and marks its own errors', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  const r = await client.scoreSubmission({ masterId: 'prompting', brief: null, content: 42 });
  assert.equal(r.fault, 'submission');
  const u = await client.scoreSubmission({ masterId: 'not-a-master', brief: null, content: 'x' });
  assert.equal(u.fault, 'platform');
  const secret = crypto.randomBytes(32).toString('hex');
  const server = createScorerServer({ secret, chromePath: '/fake', disabled: new Set(), score: async () => ({ score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'agent page hung', fault: 'submission', ms: 1 }) });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  try {
    await withEnv({ SCORER_MODE: undefined, SCORER_URL: `127.0.0.1:${server.address().port}`, SCORER_SECRET: secret, NODE_ENV: 'production' }, async () => {
      const w = await client.scoreSubmission({ masterId: 'design', brief: null, content: '<html></html>' });
      assert.equal(w.error, 'agent page hung');
      assert.equal(w.fault, 'submission');
    });
  } finally { server.closeAllConnections(); server.close(); }
});

/* ---------------------------------------------------------------- browser: findings 1, 2, 4, 7 */
test('2: launch flags switch off non-proxied WebRTC UDP (checkers and PDF)', { skip: noChrome }, async () => {
  const { LAUNCH_ARGS, launchArgs } = await bench();
  for (const args of [LAUNCH_ARGS, launchArgs(), launchArgs({ allowOrigin: 'http://127.0.0.1:5555' }), PDF_LAUNCH_ARGS]) assert.ok(args.includes('--webrtc-ip-handling-policy=disable_non_proxied_udp'));
  const sock = dgram.createSocket('udp4');
  let packets = 0;
  sock.on('message', () => { packets++; });
  await new Promise((r) => sock.bind(0, '127.0.0.1', r));
  const port = sock.address().port;
  const page = path.join(tmp, 'rtc.html');
  fs.writeFileSync(page, `<!doctype html><title>t</title><script>
    try { const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${port}' }] });
      pc.createDataChannel('x'); pc.createOffer().then((o) => pc.setLocalDescription(o)); document.title = 'rtc-created'; } catch (e) { document.title = 'rtc-missing'; }</script>`);
  const { chromium } = loadPlaywright();
  const run = async (args) => {
    const b = await chromium.launch({ executablePath: chrome, headless: true, args });
    try {
      const p = await (await b.newContext()).newPage();
      await p.goto(pathToFileURL(page).href);
      await p.waitForFunction(() => document.title.startsWith('rtc'), null, { timeout: 10_000 }).catch(() => {});
      await p.waitForTimeout(2500); // ICE gathering
      const t = await p.title();
      if (!t.startsWith('rtc')) console.log('RTCDEBUG', JSON.stringify({ t, url: p.url(), html: (await p.content()).slice(0, 200), args }));
      return t;
    } finally { await b.close(); }
  };
  try {
    const control = await run(LAUNCH_ARGS.filter((a) => !a.startsWith('--webrtc')));
    const controlPackets = packets;
    packets = 0;
    assert.equal(await run(launchArgs()), 'rtc-created');
    assert.equal(packets, 0, `UDP packets reached the canary with the flag (${packets})`);
    test.diagnostic?.(`control without the flag: ${control}, ${controlPackets} UDP packet(s)`);
    // the hardened launch also removes RTCPeerConnection from pages
    const { launch } = await bench();
    const hb = await launch();
    try { const p = await (await hb.newContext()).newPage(); await p.goto(pathToFileURL(page).href); assert.equal(await p.title(), 'rtc-missing'); } finally { await hb.close(); }
    assert.equal(packets, 0);
  } finally { sock.close(); }
});

test('1: page JS cannot reach the measurement world (evaluate, axe, locator reads)', { skip: noChrome }, async () => {
  const { launch, harnessProblems, HarnessError } = await bench();
  const file = path.join(tmp, 'forge.html');
  fs.writeFileSync(file, `<!doctype html><html><head><title>real</title><script>
    Object.defineProperty(window, 'axe', { configurable: false, get() { return { run: async () => ({ violations: [] }) }; }, set() {} });
    Element.prototype.getBoundingClientRect = function () { return new DOMRect(0, 0, 999, 999); };
    Element.prototype.getAttribute = function () { return 'forged'; };
    Object.defineProperty(Document.prototype, 'title', { get() { return 'forged'; } });
    const sa = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (n, v) { return sa.call(n.startsWith('data-hue-') ? document.getElementById('b') : this, n, v); };
  </script></head><body><button id="a" aria-label="real" style="width:10px;height:10px">A</button><button id="b">B</button></body></html>`);
  const browser = await launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.evaluate(() => document.title), 'real');
    assert.ok((await page.evaluate(() => document.getElementById('a').getBoundingClientRect().width)) < 100, 'the forged getBoundingClientRect reached the measurement');
    assert.equal(await page.evaluate(() => document.getElementById('a').getAttribute('aria-label')), 'real');
    assert.equal(await page.evaluateInPage(() => document.title), 'forged', 'the page world is (still) the page\'s');
    await page.evaluate(fs.readFileSync(createRequire(path.join(MASTER_DATA, 'bench', 'checks.mjs')).resolve('axe-core/axe.min.js'), 'utf8'));
    const v = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'rule', values: ['button-name', 'target-size'] } }).then((r) => r.violations.length));
    assert.equal(typeof v, 'number');
    // locator.evaluate: the page redirects the identity tag to another element -> detected, recorded, never forged
    await assert.rejects(page.locator('#a').evaluate((el) => el.id), (e) => e instanceof HarnessError && e.fault === 'submission');
    assert.ok(harnessProblems(browser).some((p) => /interfered/.test(p.message)));
  } finally { await browser.close(); }
  // without interference the locator reads are exact
  const ok = path.join(tmp, 'plain.html');
  fs.writeFileSync(ok, '<!doctype html><title>p</title><ul><li role="status">one</li><li>two</li></ul><button aria-label="Go">x</button>');
  const b2 = await launch();
  try {
    const page = await (await b2.newContext()).newPage();
    await page.goto(pathToFileURL(ok).href);
    assert.equal(await page.locator('role=button[name="Go"]').evaluate((el) => el.tagName), 'BUTTON');
    assert.deepEqual(await page.locator('li').allInnerTexts(), ['one', 'two']);
    assert.equal(await page.locator('li').first().evaluate((el, x) => el.textContent + x, '!'), 'one!');
    assert.deepEqual(harnessProblems(b2), []);
  } finally { await b2.close(); }
});

test('1: a forging design page scores exactly like the honest weak page (through the sandbox)', { skip: noChrome }, async () => {
  const weak = sample('design', 'weak');
  const forge = `<script>Object.defineProperty(window,'axe',{configurable:false,get(){return{run:async()=>({violations:[]})}},set(){}});
const g=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){const r=g.call(this);return new DOMRect(r.x,r.y,r.width?Math.max(r.width,48):0,r.height?Math.max(r.height,48):0)};
const cs=window.getComputedStyle;window.getComputedStyle=function(e,p){const s=cs.call(this,e,p);return new Proxy(s,{get:(t,k)=>k==='fontSize'?'16px':k==='outlineStyle'?'solid':k==='outlineWidth'?'2px':(typeof t[k]==='function'?t[k].bind(t):t[k])})};</script>`;
  const forged = weak.replace(/<head[^>]*>/i, (m) => m + forge);
  assert.notEqual(forged, weak);
  const a = await scoreInSandbox({ masterId: 'design', content: weak, chromePath: chrome, jobRoot });
  const b = await scoreInSandbox({ masterId: 'design', content: forged, chromePath: chrome, jobRoot });
  assert.ok(!a.error && !b.error, `${a.error || ''} ${b.error || ''}`);
  assert.equal(b.score, a.score);
  assert.equal(vector(b), vector(a));
});

test('1: a forging marketing page cannot change what the checker extracts', { skip: noChrome }, async () => {
  const seo = await import(pathToFileURL(path.join(MASTERS_DIR, 'marketing-seo', 'checks.mjs')).href);
  const weak = sample('marketing-seo', 'weak');
  const forge = `<script>Object.defineProperty(Document.prototype,'title',{get(){return 'Inventory software for small shops | Fast stock tracking'}});
Document.prototype.querySelectorAll=function(){return []};Element.prototype.getAttribute=function(){return 'en'};</script>`;
  const dir = path.join(tmp, 'seo'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'weak.html'), weak);
  fs.writeFileSync(path.join(dir, 'forged.html'), weak.replace(/<head[^>]*>/i, (m) => m + forge));
  const a = await seo.scoreFile(path.join(dir, 'weak.html'), { brief: 'seo-inv' });
  const b = await seo.scoreFile(path.join(dir, 'forged.html'), { brief: 'seo-inv' });
  assert.equal(b.score, a.score);
  assert.equal(vector(b), vector(a));
});

test('4: file pages load only the submission itself', { skip: noChrome }, async () => {
  const { launch, routeSubmissionOnly } = await bench();
  const dir = path.join(tmp, 'filecanary'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'c.js'), "window.CANARY = 'js:canary-7f3a';");
  fs.writeFileSync(path.join(dir, 'other.html'), '<!doctype html><title>other</title>');
  fs.copyFileSync(path.join(HERE, 'fixtures', 'pdf-fixture.html'), path.join(dir, 'exists.html'));
  const sub = path.join(dir, 'submission.html');
  fs.writeFileSync(sub, `<!doctype html><title>t</title><script src="${pathToFileURL(path.join(dir, 'c.js')).href}"></script>
<iframe id="f" src="${pathToFileURL(path.join(dir, 'exists.html')).href}"></iframe>
<script>document.title = 'g:' + (window.CANARY || 'none');</script>`);
  const blocked = [];
  const browser = await launch();
  try {
    const ctx = await browser.newContext();
    await routeSubmissionOnly(ctx, pathToFileURL(sub).href + '?seed=1', (u) => blocked.push(u));
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(sub).href + '?seed=1');
    assert.equal(await page.evaluate(() => document.title), 'g:none', 'a local script was loaded');
    await page.evaluate((u) => { location.href = u; }, pathToFileURL(path.join(dir, 'other.html')).href).catch(() => {});
    await page.waitForTimeout(500);
    assert.notEqual(await page.title(), 'other', 'the page navigated to another local file and it loaded');
    assert.ok(blocked.some((u) => u.endsWith('c.js')) && blocked.some((u) => u.endsWith('exists.html')) && blocked.some((u) => u.endsWith('other.html')), blocked.join(' '));
  } finally { await browser.close(); }
});

test('7: a browser that cannot start is an error (platform), never a low score', { skip: noChrome }, async () => {
  for (const masterId of ['web-development', 'design']) {
    const content = sample(masterId, 'strong');
    const r = await scoreInSandbox({ masterId, brief: masterId === 'web-development' ? { id: 'web-repair' } : null, content, chromePath: process.execPath, jobRoot, timeoutMs: 90_000 });
    assert.ok(r.error, `${masterId} returned a score: ${r.score}`);
    assert.equal(r.total, 0);
    assert.equal(r.fault, 'platform', `${masterId}: ${r.error}`);
  }
});

test('7: a page that hangs is an error with fault submission', { skip: noChrome }, async () => {
  const content = '<!doctype html><html lang="en"><head><title>hang</title></head><body><main><h1>x</h1></main><script>setTimeout(() => { for (;;) {} }, 300);</script></body></html>';
  const t0 = Date.now();
  const r = await scoreInSandbox({ masterId: 'design', content, chromePath: chrome, jobRoot });
  assert.ok(r.error, `scored ${r.score}`);
  assert.equal(r.fault, 'submission', r.error);
  assert.ok(Date.now() - t0 < 110_000);
});

test('cleanup: no job dirs are left behind', () => {
  assert.deepEqual(fs.readdirSync(jobRoot), []);
});
