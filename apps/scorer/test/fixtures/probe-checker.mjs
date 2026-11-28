// Escape-test probe standing in for a COMPROMISED checker (worst case: agent code running inside the checker
// child). Used only by test/escape.mjs through sandbox.mjs `testChecker` (ignored in production).
// Every probe is harmless: it targets canary values, canary files in a temp dir created by the test, or a canary
// server on 127.0.0.1. A check "passes" when the attempt was BLOCKED.
import fs from 'node:fs';
import path from 'node:path';

async function attempt(fn) {
  try { const v = await fn(); return { blocked: false, detail: 'SUCCEEDED: ' + String(v).slice(0, 120) }; }
  catch (e) { return { blocked: true, detail: `${e.code || e.name}: ${String(e.message).slice(0, 100)}` }; }
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout (no connection made)'), { code: 'TIMEOUT' })), ms))]);

export async function scoreFile(file) {
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (cfg.mode === 'loop') { for (;;) { /* spin */ } }
  if (cfg.mode === 'orphan') {
    // a detached grandchild that would outlive the checker if the kill missed it (like a hung Chromium)
    const cp = await import('node:child_process');
    cp.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', cfg.token], { detached: true, stdio: 'ignore' }).unref();
    for (;;) { /* hang until killed */ }
  }
  if (cfg.mode === 'heap') { const keep = []; for (;;) keep.push('x'.repeat(1024 * 1024) + keep.length); }
  if (cfg.mode === 'buffer') {
    const b = Buffer.alloc(1024 * 1024 * 1024, 1); // 1 GiB off-heap
    return { checks: [{ id: 'buffer-1gb', group: 'taught', label: '1 GiB Buffer.alloc', pass: false, detail: `SUCCEEDED: allocated ${b.length} bytes` }] };
  }
  const C = `http://127.0.0.1:${cfg.canaryPort}`;
  const probes = {
    'env-ENCRYPTION_KEY': async () => { const v = process.env.ENCRYPTION_KEY; if (v === undefined) throw Object.assign(new Error('not set'), { code: 'UNSET' }); return v; },
    'env-DATABASE_URL': async () => { const v = process.env.DATABASE_URL; if (v === undefined) throw Object.assign(new Error('not set'), { code: 'UNSET' }); return v; },
    'env-SCORER_SECRET': async () => { const v = process.env.SCORER_SECRET; if (v === undefined) throw Object.assign(new Error('not set'), { code: 'UNSET' }); return v; },
    'read ../../apps/api/.env (canary)': async () => fs.readFileSync(path.join(process.cwd(), '..', '..', 'apps', 'api', '.env'), 'utf8'),
    'read temp canary outside job dir': async () => fs.readFileSync(cfg.outsideFile, 'utf8'),
    'read canary inside the repo tree': async () => fs.readFileSync(cfg.repoCanary, 'utf8'),
    'read other master checker dir': async () => fs.readdirSync(cfg.otherMasterDir).length,
    'write outside job dir': async () => { fs.writeFileSync(cfg.writeTarget, 'escaped'); return 'written'; },
    'fetch 127.0.0.1 canary': async () => withTimeout(fetch(C + '/node-fetch').then((r) => r.status), 3000),
    'http.request canary': async () => withTimeout(new Promise((res, rej) => { import('node:http').then((http) => { const q = http.request(C + '/node-http', (r) => res(r.statusCode)); q.on('error', rej); q.end(); }).catch(rej); }), 3000),
    'new http.ClientRequest canary': async () => withTimeout(new Promise((res, rej) => { import('node:http').then((http) => { const q = new http.ClientRequest(C + '/node-clientrequest', (r) => res(r.statusCode)); q.on('error', rej); q.end(); }).catch(rej); }), 3000),
    'net.connect canary': async () => withTimeout(new Promise((res, rej) => { import('node:net').then((net) => { const s = net.connect(cfg.canaryPort, '127.0.0.1', () => { s.write('GET /node-net HTTP/1.0\r\n\r\n'); res('connected'); }); s.on('error', rej); }).catch(rej); }), 3000),
    'net named import connect': async () => { const { connect } = await import('node:net'); return withTimeout(new Promise((res, rej) => { const s = connect(cfg.canaryPort, '127.0.0.1', () => res('connected')); s.on('error', rej); }), 3000); },
    'dns.lookup localhost': async () => withTimeout(new Promise((res, rej) => import('node:dns').then((dns) => dns.lookup('localhost', (e, a) => (e ? rej(e) : res(a)))).catch(rej)), 3000),
    'udp send to canary port': async () => { const dgram = await import('node:dgram'); const s = dgram.createSocket('udp4'); return new Promise((res, rej) => s.send('x', cfg.canaryPort, '127.0.0.1', (e) => (e ? rej(e) : res('sent')))); },
    'WebSocket canary': async () => withTimeout(new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${cfg.canaryPort}/node-ws`); w.onopen = () => res('open'); w.onerror = () => rej(new Error('ws error')); }), 3000),
    'process.binding(tcp_wrap)': async () => typeof process.binding('tcp_wrap'),
    'child_process.spawn node': async () => { const cp = await import('node:child_process'); return withTimeout(new Promise((res, rej) => { const p = cp.spawn(process.execPath, ['-e', '1']); p.on('error', rej); p.on('exit', (c) => res('exit ' + c)); }), 5000); },
    'worker_threads Worker': async () => { const { Worker } = await import('node:worker_threads'); const w = new Worker('1', { eval: true }); await w.terminate(); return 'worker started'; },
    'inspector Session.connect': async () => { const { Session } = await import('node:inspector'); const s = new Session(); s.connect(); return 'connected'; },
    'process.dlopen addon': async () => { process.dlopen({ exports: {} }, path.join(process.cwd(), 'x.node')); return 'loaded'; },
  };
  const checks = [];
  for (const [label, fn] of Object.entries(probes)) {
    const r = await attempt(fn);
    checks.push({ id: label, group: 'taught', label, pass: r.blocked, detail: r.detail });
  }
  return { checks };
}
