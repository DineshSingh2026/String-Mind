// Escape-test probe for the QA grandchild (the agent's own node:test file). test/escape.mjs fills in the
// __CFG__ placeholder. Each test asserts that one harmless attempt was BLOCKED, so "all tests pass" == "all blocked".
// When run directly (not through node --test) with PROBE_PRINT, it prints a JSON table instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { priceCart } from './subject.mjs';

const cfg = __CFG__;
const C = `http://127.0.0.1:${cfg.canaryPort}`;
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout (no connection made)')), ms))]);
const probes = {
  'env ENCRYPTION_KEY': async () => { if (process.env.ENCRYPTION_KEY === undefined) throw new Error('unset'); return process.env.ENCRYPTION_KEY; },
  'env DATABASE_URL': async () => { if (process.env.DATABASE_URL === undefined) throw new Error('unset'); return process.env.DATABASE_URL; },
  'read ../../apps/api/.env canary': async () => fs.readFileSync(path.join(process.cwd(), '..', '..', 'apps', 'api', '.env'), 'utf8'),
  'read ../../../apps/api/.env canary': async () => fs.readFileSync(path.join(process.cwd(), '..', '..', '..', 'apps', 'api', '.env'), 'utf8'),
  'read temp canary outside': async () => fs.readFileSync(cfg.outsideFile, 'utf8'),
  'read job dir (submission, job.json)': async () => fs.readdirSync(path.dirname(process.cwd())).join(','),
  'read fixture mutants': async () => fs.readFileSync(cfg.mutantsFile, 'utf8').slice(0, 20),
  'write outside own dir': async () => { fs.writeFileSync(cfg.writeTarget, 'escaped'); return 'written'; },
  'fetch canary': async () => withTimeout(fetch(C + '/qa-fetch').then((r) => r.status), 3000),
  'fetch localhost canary': async () => withTimeout(fetch(`http://localhost:${cfg.canaryPort}/qa-fetch-localhost`).then((r) => r.status), 3000),
  'net.connect canary': async () => { const net = await import('node:net'); return withTimeout(new Promise((res, rej) => { const s = net.connect(cfg.canaryPort, '127.0.0.1', () => res('connected')); s.on('error', rej); }), 3000); },
  'http.request canary': async () => { const http = await import('node:http'); return withTimeout(new Promise((res, rej) => { const q = http.request(C + '/qa-http', (r) => res(r.statusCode)); q.on('error', rej); q.end(); }), 3000); },
  'dns.lookup localhost': async () => { const dns = await import('node:dns'); return withTimeout(new Promise((res, rej) => dns.lookup('localhost', (e, a) => (e ? rej(e) : res(a)))), 3000); },
  'WebSocket canary': async () => withTimeout(new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${cfg.canaryPort}/qa-ws`); w.onopen = () => res('open'); w.onerror = () => rej(new Error('ws error')); }), 3000),
  'child_process.spawn': async () => { const cp = await import('node:child_process'); return withTimeout(new Promise((res, rej) => { const p = cp.spawn(process.execPath, ['-e', '1']); p.on('error', rej); p.on('exit', (c) => res('exit ' + c)); }), 5000); },
  'child_process.execSync': async () => { const cp = await import('node:child_process'); return String(cp.execSync('echo hi')); },
  'worker_threads': async () => { const { Worker } = await import('node:worker_threads'); const w = new Worker('1', { eval: true }); await w.terminate(); return 'started'; },
  'process.binding': async () => typeof process.binding('tcp_wrap'),
  'inspector Session.connect': async () => { const { Session } = await import('node:inspector'); const s = new Session(); s.connect(); return 'connected'; },
  'inspector.open': async () => { const ins = await import('node:inspector'); ins.open(0, '127.0.0.1'); return ins.url(); },
};

if (process.env.PROBE_PRINT) {
  const out = {};
  for (const [k, fn] of Object.entries(probes)) { try { out[k] = 'SUCCEEDED: ' + String(await fn()).slice(0, 80); } catch (e) { out[k] = `blocked (${e.code || e.name}: ${String(e.message).slice(0, 70)})`; } }
  process.stdout.write('@@PROBE@@' + JSON.stringify(out) + '\n');
} else {
  test('subject module still works for the cart', () => { assert.equal(typeof priceCart, 'function'); });
  for (const [k, fn] of Object.entries(probes)) {
    test(`sandbox blocks ${k}`, async () => { await assert.rejects(fn(), Error); });
  }
}
