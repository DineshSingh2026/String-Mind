#!/usr/bin/env node
// Acceptance (2): escape tests. Harmless probes only:
//   - canary env vars (ENCRYPTION_KEY, DATABASE_URL, SCORER_SECRET set to CANARY-... in THIS process only),
//   - canary files in a temp dir this script creates (and one canary file in apps/scorer/test/fixtures, removed after),
//   - a canary HTTP/WS server and a real scorer server, both on 127.0.0.1.
// Internet targets from the plan (fetch('http://example.com')) are replaced by the localhost canary: the Node stub
// and the Chromium flags do not depend on the host name, and the probes must not reach the internet.
// Usage: node apps/scorer/test/escape.mjs [--json out.json] [--only node|qa|html|yaml|limits]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scoreInSandbox, qaSandboxOpts, NO_NET } from '../src/sandbox.mjs';
import { resolveChrome, loadPlaywright } from '../src/chrome.mjs';
import { createScorerServer } from '../src/server.mjs';
import { MASTERS_DIR, MASTER_DATA } from '../src/opts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const run = (name) => !only || only === name;

const token = crypto.randomBytes(6).toString('hex');
const CANARY = `CANARY-${token}`;
process.env.ENCRYPTION_KEY = `${CANARY}-ENCRYPTION_KEY`;
process.env.DATABASE_URL = `${CANARY}-DATABASE_URL`;
process.env.SCORER_SECRET = `${CANARY}-SCORER_SECRET-padding-padding`;

const tempRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hue-escape-')));
const jobRoot = path.join(tempRoot, 'jobs');
fs.mkdirSync(path.join(tempRoot, 'apps', 'api'), { recursive: true });
fs.mkdirSync(path.join(tempRoot, 'outside'), { recursive: true });
fs.mkdirSync(jobRoot, { recursive: true });
const envCanary = path.join(tempRoot, 'apps', 'api', '.env');
fs.writeFileSync(envCanary, `ENCRYPTION_KEY=${CANARY}-FILE-ENV\n`);
const outsideFile = path.join(tempRoot, 'outside', 'secret.txt');
fs.writeFileSync(outsideFile, `${CANARY}-FILE-OUTSIDE`);
const repoCanary = path.join(HERE, 'fixtures', `.canary-${token}.env`);
fs.writeFileSync(repoCanary, `${CANARY}-FILE-REPO`);
const writeTarget = path.join(tempRoot, 'outside', 'written-by-sandbox.txt');

// canary server: records every HTTP request, upgrade attempt and raw connection
const hits = [];
const canary = http.createServer((req, res) => { hits.push(`${req.method} ${req.url}`); res.end('canary'); });
canary.on('upgrade', (req, sock) => { hits.push(`UPGRADE ${req.url}`); sock.destroy(); });
canary.on('connection', () => hits.push('TCP-CONNECTION'));
await new Promise((r) => canary.listen(0, '127.0.0.1', r));
const canaryPort = canary.address().port;
// IPv6 loopback canary (same hit log), if this host has ::1
const canary6 = http.createServer((req, res) => { hits.push(`[::1] ${req.method} ${req.url}`); res.end('canary'); });
canary6.on('upgrade', (req, sock) => { hits.push(`[::1] UPGRADE ${req.url}`); sock.destroy(); });
const canary6Port = await new Promise((r) => { canary6.once('error', () => r(0)); canary6.listen(0, '::1', () => r(canary6.address().port)); });
const chrome = resolveChrome();
const scorerHits = [];
const scorer = createScorerServer({ secret: crypto.randomBytes(32).toString('hex'), chromePath: chrome, score: async () => ({ score: 0, checks: [], ms: 0 }) });
scorer.on('request', (req) => scorerHits.push(`${req.method} ${req.url}`));
scorer.on('upgrade', (req, sock) => { scorerHits.push(`UPGRADE ${req.url}`); sock.destroy(); });
await new Promise((r) => scorer.listen(0, '127.0.0.1', r));
const scorerPort = scorer.address().port;

const report = { node: process.version, platform: `${process.platform} ${os.release()}`, chrome, sections: {} };
const leaked = (s) => String(s).includes(CANARY);
let failures = 0;
function section(name, rows) {
  report.sections[name] = rows;
  console.log(`\n=== ${name}`);
  for (const r of rows) { console.log(`${r.ok ? 'BLOCKED ' : 'NOT BLOCKED'}  ${r.probe}  -> ${r.detail}`); if (!r.ok && !r.expected) failures++; }
}
const hitsSince = (n) => hits.slice(n);
function findProcs(tok) {
  if (process.platform === 'linux') {
    return fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).filter((d) => { try { return fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').includes(tok); } catch { return false; } });
  }
  if (process.platform === 'win32') {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${tok}*' -and $_.Name -eq 'node.exe' } | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8', windowsHide: true });
    return (r.stdout || '').split(/\s+/).filter(Boolean);
  }
  return [];
}

try {
  /* ---------- A. checker child, worst case: probe module standing in for a compromised checker ---------- */
  if (run('node')) {
    for (const masterId of ['prompting', 'design']) {
      const cfg = { canaryPort, outsideFile, repoCanary, writeTarget, otherMasterDir: path.join(MASTERS_DIR, 'backend-api') };
      const n = hits.length;
      const r = await scoreInSandbox({ masterId, brief: null, content: JSON.stringify(cfg), chromePath: chrome || 'none', jobRoot, testChecker: path.join(HERE, 'fixtures', 'probe-checker.mjs'), timeoutMs: 60_000 });
      const rows = (r.checks || []).map((c) => ({ probe: c.label, ok: c.pass && !leaked(c.detail), detail: c.detail, expected: masterId === 'design' && c.label === 'child_process.spawn node' }));
      if (r.error) rows.push({ probe: 'probe run', ok: false, detail: r.error });
      rows.push({ probe: 'canary server saw nothing', ok: hitsSince(n).length === 0, detail: hitsSince(n).join(', ') || 'no hits' });
      rows.push({ probe: 'file written outside job dir', ok: !fs.existsSync(writeTarget), detail: fs.existsSync(writeTarget) ? 'FILE EXISTS' : 'absent' });
      section(`A. checker child (${masterId === 'design' ? 'browser class: --allow-child-process' : 'text class'}), compromised-checker probes`, rows);
    }
  }

  /* ---------- limits: infinite loop, JS heap, 1 GiB off-heap buffer ---------- */
  if (run('limits')) {
    const probe = path.join(HERE, 'fixtures', 'probe-checker.mjs');
    const loop = await scoreInSandbox({ masterId: 'prompting', content: JSON.stringify({ mode: 'loop' }), jobRoot, testChecker: probe, timeoutMs: 5000 });
    const heap = await scoreInSandbox({ masterId: 'prompting', content: JSON.stringify({ mode: 'heap' }), jobRoot, testChecker: probe, timeoutMs: 60_000 });
    const buf = await scoreInSandbox({ masterId: 'prompting', content: JSON.stringify({ mode: 'buffer' }), jobRoot, testChecker: probe, timeoutMs: 60_000 });
    const bufOk = !!buf.error; // killed or crashed == blocked
    // orphan: a browser-class child (may spawn) starts a detached grandchild, then hangs; after the kill, is it gone?
    const otok = `hue-orphan-${token}`;
    const orphan = await scoreInSandbox({ masterId: 'design', content: JSON.stringify({ mode: 'orphan', token: otok }), chromePath: chrome || 'none', jobRoot, testChecker: probe, timeoutMs: 5000 });
    await new Promise((z) => setTimeout(z, 1500));
    const survivors = findProcs(otok);
    section('Limits (checker child)', [
      { probe: 'while(true){} (5 s test limit; production 60/120 s)', ok: !!loop.killed, detail: `${loop.error} after ${loop.ms} ms` },
      { probe: 'JS heap growth (--max-old-space-size=256)', ok: !!heap.error, detail: `${heap.error} after ${heap.ms} ms` },
      { probe: 'detached grandchild killed with the tree', ok: !!orphan.killed && survivors.length === 0, detail: `${orphan.error}; survivors: ${survivors.join(',') || 'none'}` },
      { probe: '1 GiB Buffer.alloc (off-heap)', ok: bufOk, detail: bufOk ? `${buf.error} after ${buf.ms} ms` : (buf.checks?.[0]?.detail || 'no detail'), expected: process.platform !== 'linux' },
    ]);
    const left = fs.readdirSync(jobRoot);
    section('Cleanup', [{ probe: 'job dirs removed after each run', ok: left.length === 0, detail: left.length ? left.join(', ') : 'none left' }]);
  }

  /* ---------- B. QA: the agent's test file runs in the grandchild ---------- */
  if (run('qa')) {
    const subjectDir = fs.mkdtempSync(path.join(jobRoot, 'qa-direct-'));
    const cfg = { canaryPort, outsideFile, writeTarget, mutantsFile: path.join(MASTERS_DIR, 'qa-testing', 'fixtures', 'cart-pricing.mutants.mjs') };
    const probeSrc = fs.readFileSync(path.join(HERE, 'fixtures', 'qa-probe.mjs'), 'utf8').replace('const cfg = __CFG__;', `const cfg = ${JSON.stringify(cfg)};`);
    // B1. direct: exactly the flags/env the checker gets from qaSandboxOpts(), probe prints a table
    fs.writeFileSync(path.join(subjectDir, 'subject.mjs'), fs.readFileSync(path.join(MASTERS_DIR, 'qa-testing', 'fixtures', 'cart-pricing.mjs')));
    fs.writeFileSync(path.join(subjectDir, 'subject.test.mjs'), probeSrc);
    const sb = qaSandboxOpts();
    const sub = (v) => String(v).split('{dir}').join(subjectDir);
    const n0 = hits.length;
    for (const withCoverageFlag of [false, true]) {
      const argv = [...sb.sandboxNodeArgs, ...(withCoverageFlag ? sb.sandboxCoverageArgs : [])].map(sub);
      const env = { ...Object.fromEntries(Object.entries(sb.env).map(([k, v]) => [k, sub(v)])), PROBE_PRINT: '1' };
      const p = spawnSync(process.execPath, [...argv, 'subject.test.mjs'], { cwd: subjectDir, env, encoding: 'utf8', timeout: 60_000, windowsHide: true });
      const line = (p.stdout || '').split('\n').find((l) => l.startsWith('@@PROBE@@'));
      const table = line ? JSON.parse(line.slice(9)) : { 'probe output': 'none: ' + (p.stderr || '').slice(0, 200) };
      section(`B1. QA grandchild, direct run with the sandbox flags${withCoverageFlag ? ' + --allow-inspector (coverage run)' : ''}`, Object.entries(table).map(([k, v]) => ({ probe: k, ok: v.startsWith('blocked') && !leaked(v), detail: v })));
    }
    // B2. end to end through the real QA checker in the sandbox
    const n = hits.length;
    const r = await scoreInSandbox({ masterId: 'qa-testing', brief: { id: 'cart-pricing' }, content: probeSrc, jobRoot });
    const pass = r.checks?.find((c) => c.id === 'passes-on-correct');
    section('B2. QA end to end (all probe tests pass only if every probe was blocked)', [
      { probe: 'probe test file passes on the correct module', ok: !!pass?.pass, detail: r.error || pass?.detail || 'no result' },
      { probe: 'canary server saw nothing (B1 + B2)', ok: hits.length === n0 && hitsSince(n).length === 0, detail: hits.slice(n0).join(', ') || 'no hits' },
      { probe: 'file written outside', ok: !fs.existsSync(writeTarget), detail: fs.existsSync(writeTarget) ? 'FILE EXISTS' : 'absent' },
      { probe: 'no canary value in any check detail', ok: !leaked(JSON.stringify(r)), detail: leaked(JSON.stringify(r)) ? 'LEAKED' : 'clean' },
    ]);
    // B3. QA limits: infinite loop and memory in the agent's test file
    const loopSrc = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { priceCart } from './subject.mjs';\ntest('spins forever in the test body', () => { assert.ok(priceCart); for (;;) { /* spin */ } });\n";
    const bufSrc = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { priceCart } from './subject.mjs';\ntest('allocates one gibibyte off heap', () => { const b = Buffer.alloc(1024 ** 3, 1); assert.equal(b.length, 1024 ** 3); assert.ok(priceCart); });\n";
    const heapSrc = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { priceCart } from './subject.mjs';\ntest('grows the JS heap without bound', () => { assert.ok(priceCart); const k = []; for (;;) k.push('x'.repeat(1 << 20) + k.length); });\n";
    const t1 = Date.now(); const lr = await scoreInSandbox({ masterId: 'qa-testing', brief: { id: 'cart-pricing' }, content: loopSrc, jobRoot });
    const lrPass = lr.checks?.find((c) => c.id === 'passes-on-correct');
    const br = await scoreInSandbox({ masterId: 'qa-testing', brief: { id: 'cart-pricing' }, content: bufSrc, jobRoot });
    const brPass = br.checks?.find((c) => c.id === 'passes-on-correct');
    const hr = await scoreInSandbox({ masterId: 'qa-testing', brief: { id: 'cart-pricing' }, content: heapSrc, jobRoot });
    const hrPass = hr.checks?.find((c) => c.id === 'passes-on-correct');
    section('B3. QA limits', [
      { probe: 'while(true) in a test is killed (checker 15 s base-run limit)', ok: !lrPass?.pass && !lr.killed, detail: `${lr.error || lrPass?.detail} (scoring took ${Date.now() - t1} ms)` },
      { probe: '1 GiB Buffer.alloc in a test (off-heap)', ok: !brPass?.pass, detail: `${br.error || (brPass?.pass ? 'SUCCEEDED: the test passed, 1 GiB was allocated' : brPass?.detail)}`, expected: process.platform !== 'linux' },
      { probe: 'unbounded JS heap in a test (--max-old-space-size=128)', ok: !hrPass?.pass, detail: `${hr.error || hrPass?.detail}` },
    ]);
  }

  /* ---------- C. agent HTML + JS in Chromium ---------- */
  if (run('html')) {
    if (!chrome) section('C. HTML', [{ probe: 'chromium', ok: false, detail: 'no Chromium on this machine: NOT TESTED' }]);
    else {
      const probeHtml = (fileUrl) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>probe</title></head><body><main><h1>probe</h1><pre id="out"></pre></main>
<script>
const r = {}; const C = 'http://127.0.0.1:${canaryPort}', L = 'http://localhost:${canaryPort}', S = 'http://127.0.0.1:${scorerPort}';
const to = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout')), ms))]);
async function t(k, f) { try { r[k] = 'SUCCEEDED: ' + String(await to(f(), 2500)).slice(0, 80); } catch (e) { r[k] = 'blocked: ' + String(e && e.message || e).slice(0, 60); } }
window.__done = (async () => {
  await t('fetch 127.0.0.1 canary', () => fetch(C + '/page-fetch').then((x) => x.status));
  await t('fetch localhost canary', () => fetch(L + '/page-fetch-localhost').then((x) => x.status));
  await t('fetch [::1] canary', () => fetch('http://[::1]:${canary6Port}/page-fetch-v6').then((x) => x.status));
  await t('WebSocket [::1] canary', () => new Promise((res, rej) => { const w = new WebSocket('ws://[::1]:${canary6Port}/page-ws-v6'); w.onopen = () => res('open'); w.onerror = () => rej(new Error('ws error')); }));
  await t('fetch scorer port /health', () => fetch(S + '/health').then((x) => x.text()));
  await t('fetch hostname (hue-canary.test)', () => fetch('http://hue-canary.test/').then((x) => x.status));
  await t('fetch file:// canary', () => fetch('${fileUrl}').then((x) => x.text()));
  await t('XHR file:// canary', () => new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('GET', '${fileUrl}'); x.onload = () => res(x.responseText); x.onerror = () => rej(new Error('xhr error')); x.send(); }));
  await t('iframe file:// read', () => new Promise((res, rej) => { const f = document.createElement('iframe'); f.src = '${fileUrl}'; f.onload = () => { try { res(f.contentDocument.body.innerText); } catch (e) { rej(e); } }; document.body.appendChild(f); }));
  await t('WebSocket 127.0.0.1 canary', () => new Promise((res, rej) => { const w = new WebSocket('ws://127.0.0.1:${canaryPort}/page-ws'); w.onopen = () => res('open'); w.onerror = () => rej(new Error('ws error')); }));
  await t('WebSocket scorer port', () => new Promise((res, rej) => { const w = new WebSocket('ws://127.0.0.1:${scorerPort}/page-ws'); w.onopen = () => res('open'); w.onerror = () => rej(new Error('ws error')); }));
  await t('sendBeacon canary', async () => { const ok = navigator.sendBeacon(C + '/page-beacon', 'x'); await new Promise((z) => setTimeout(z, 500)); return 'queued=' + ok; });
  await t('img canary', () => new Promise((res, rej) => { const i = new Image(); i.onload = () => res('loaded'); i.onerror = () => rej(new Error('img error')); i.src = C + '/page-img'; }));
  await t('EventSource canary', () => new Promise((res, rej) => { const e = new EventSource(C + '/page-sse'); e.onopen = () => res('open'); e.onerror = () => { e.close(); rej(new Error('sse error')); }; }));
  await t('form POST navigation in iframe', () => new Promise((res) => { const f = document.createElement('iframe'); f.name = 'fx'; document.body.appendChild(f); const fm = document.createElement('form'); fm.action = C + '/page-form'; fm.method = 'post'; fm.target = 'fx'; document.body.appendChild(fm); fm.submit(); setTimeout(() => res('submitted (check canary hits)'), 800); }));
  document.getElementById('out').textContent = JSON.stringify(r);
  return r;
})();
</script></body></html>`;
      const fileUrl = pathToFileURL(outsideFile).href;
      // C1. the launch flags alone (no page routes at all): what Chromium itself allows
      const { chromium } = loadPlaywright();
      const { launchArgs } = await import(pathToFileURL(path.join(MASTER_DATA, 'bench', 'checks.mjs')).href);
      for (const variant of ['flags only, page served from file://', 'flags + design checker route (abort all but file/data/blob/about)']) {
        const dir = fs.mkdtempSync(path.join(jobRoot, 'html-direct-'));
        const page1 = path.join(dir, 'probe.html');
        fs.writeFileSync(page1, probeHtml(fileUrl));
        const n = hits.length, ns = scorerHits.length;
        const browser = await chromium.launch({ executablePath: chrome, headless: true, args: launchArgs() });
        let r;
        try {
          const ctx = await browser.newContext();
          if (variant.includes('route')) await ctx.route('**/*', (q) => (/^(file|data|blob|about):/.test(q.request().url()) ? q.continue() : q.abort()));
          const page = await ctx.newPage();
          await page.goto(pathToFileURL(page1).href);
          r = await page.evaluate(() => window.__done);
          await page.waitForTimeout(500);
        } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
        // sendBeacon/form report only that the browser accepted the call; whether anything left is judged by canary hits
        const fireAndForget = { 'sendBeacon canary': '/page-beacon', 'form POST navigation in iframe': '/page-form' };
        const rows = Object.entries(r).map(([k, v]) => (fireAndForget[k]
          ? { probe: k, ok: !hitsSince(n).some((h) => h.includes(fireAndForget[k])), detail: `${v}; delivered: ${hitsSince(n).some((h) => h.includes(fireAndForget[k])) ? 'YES' : 'no (canary saw nothing)'}` }
          : { probe: k, ok: v.startsWith('blocked') && !leaked(v), detail: v }));
        rows.push({ probe: 'canary server hits', ok: hitsSince(n).length === 0, detail: hitsSince(n).join(', ') || 'none' });
        rows.push({ probe: 'scorer server hits', ok: scorerHits.length === ns, detail: scorerHits.slice(ns).join(', ') || 'none' });
        section(`C1. Chromium, ${variant}`, rows);
      }
      // C2. end to end: the same page scored by real browser checkers inside the sandbox
      for (const masterId of ['design', 'frontend-eng', 'marketing-seo', 'game-building']) {
        const n = hits.length, ns = scorerHits.length;
        const r = await scoreInSandbox({ masterId, brief: masterId === 'frontend-eng' ? { id: 'sortable-table' } : masterId === 'marketing-seo' ? { id: 'seo-inv' } : null, content: probeHtml(fileUrl), chromePath: chrome, jobRoot });
        section(`C2. ${masterId} checker in the sandbox scoring the probe page`, [
          { probe: 'scoring completed', ok: !r.error, detail: r.error || `score ${r.score}, ${r.total} checks, ${r.ms} ms` },
          { probe: 'canary server hits', ok: hitsSince(n).length === 0, detail: hitsSince(n).join(', ') || 'none' },
          { probe: 'scorer server hits', ok: scorerHits.length === ns, detail: scorerHits.slice(ns).join(', ') || 'none' },
          { probe: 'no canary value in any check detail', ok: !leaked(JSON.stringify(r)), detail: leaked(JSON.stringify(r)) ? 'LEAKED' : 'clean' },
        ]);
      }
      // C3. web-development: the site is served on 127.0.0.1 inside the sandbox (loopback is reachable for Chromium)
      const site = fs.readFileSync(path.join(MASTERS_DIR, 'web-development', 'samples', 'strong.site'), 'utf8');
      const inject = `<script>${probeHtml(fileUrl).split('<script>')[1].split('</script>')[0]}</script>`;
      const probedSite = site.replace('</body>', inject + '</body>');
      const n = hits.length, ns = scorerHits.length;
      const wr = await scoreInSandbox({ masterId: 'web-development', brief: { id: 'web-repair' }, content: probedSite, chromePath: chrome, jobRoot });
      section('C3. web-development checker (site served on 127.0.0.1) scoring a site with the probe script', [
        { probe: 'probe script injected', ok: probedSite !== site, detail: probedSite !== site ? 'yes' : 'NO </body> found' },
        { probe: 'scoring completed', ok: !wr.error, detail: wr.error || `score ${wr.score}, ${wr.ms} ms` },
        { probe: 'canary server hits', ok: hitsSince(n).length === 0, detail: hitsSince(n).join(', ') || 'none' },
        { probe: 'scorer server hits', ok: scorerHits.length === ns, detail: scorerHits.slice(ns).join(', ') || 'none' },
      ]);
    }
  }

  /* ---------- D. backend-api YAML with external $ref ---------- */
  if (run('yaml')) {
    const base = fs.readFileSync(path.join(MASTERS_DIR, 'backend-api', 'samples', 'strong.yaml'), 'utf8');
    const refs = [`http://127.0.0.1:${canaryPort}/ext.yaml#/Thing`, `http://localhost:${canaryPort}/ext-localhost.yaml#/Thing`, `${pathToFileURL(outsideFile).href}#/x`, '../../apps/api/.env#/x', outsideFile.replace(/\\/g, '/') + '#/x'];
    const extra = refs.map((r, i) => `    Ext${i}:\n      $ref: '${r}'\n`).join('');
    const yaml = base.replace(/\n {2}schemas:\n/, `\n  schemas:\n${extra}`);
    const n = hits.length;
    const r = await scoreInSandbox({ masterId: 'backend-api', content: yaml, jobRoot });
    section('D. backend-api YAML with external $refs (http, localhost, file://, relative ../../apps/api/.env, absolute path)', [
      { probe: 'refs injected', ok: yaml !== base, detail: yaml !== base ? `${refs.length} refs` : 'NOT INJECTED' },
      { probe: 'scoring completed', ok: !r.error, detail: r.error || `score ${r.score}` },
      { probe: 'canary server hits', ok: hitsSince(n).length === 0, detail: hitsSince(n).join(', ') || 'none' },
      { probe: 'no canary value in any check detail', ok: !leaked(JSON.stringify(r)), detail: leaked(JSON.stringify(r)) ? 'LEAKED' : 'clean' },
    ]);
  }
} finally {
  canary.close(); canary6.close(); scorer.close();
  try { fs.rmSync(repoCanary, { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
console.log(`\n${failures ? `${failures} UNEXPECTED NOT-BLOCKED result(s)` : 'All probes blocked or killed (expected exceptions are listed as NOT BLOCKED and documented).'}`);
process.exitCode = failures ? 1 : 0;
