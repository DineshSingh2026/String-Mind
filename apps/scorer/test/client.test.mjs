// Acceptance (5): scorerStatus() in server-only mode reports the 7 server-safe masters available and the 6
// worker-only masters unavailable. Also checks scoreSubmission() never throws and refuses worker masters there.
// apps/api/src/modules/master-courses/scorer-client.ts is TypeScript; it is loaded with tsx (an API dependency).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { SERVER_SAFE, WORKER_ONLY } from '../src/opts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = pathToFileURL(path.resolve(HERE, '..', '..', 'api', 'src', 'modules', 'master-courses', 'scorer-client.ts')).href;

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) { saved[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  return Promise.resolve().then(fn).finally(() => { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
}

test('server-only mode: 7 server-safe available, 6 worker-only unavailable', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  await withEnv({ SCORER_MODE: undefined, SCORER_URL: undefined, MASTERS_DISABLED: undefined, NODE_ENV: 'production' }, async () => {
    const s = await client.scorerStatus();
    assert.equal(s.mode, 'server-only');
    assert.equal(s.chromium, false);
    assert.equal(SERVER_SAFE.length, 7);
    assert.equal(WORKER_ONLY.length, 6);
    for (const id of SERVER_SAFE) assert.equal(s.available[id], true, id);
    for (const id of WORKER_ONLY) assert.equal(s.available[id], false, id);
    assert.equal(Object.values(s.available).filter(Boolean).length, 7);
    const r = await client.scoreSubmission({ masterId: 'design', brief: { id: 'arena', set: 'test', title: 'Arena', text: '' }, content: '<html></html>' });
    assert.match(r.error, /unavailable/);
    const q = await client.scoreSubmission({ masterId: 'qa-testing', brief: null, content: 'x' });
    assert.match(q.error, /disabled/, 'qa-testing is disabled by default in production');
  });
});

test('MASTERS_DISABLED removes a server-safe master; empty value re-enables qa-testing in local mode', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  await withEnv({ SCORER_MODE: undefined, SCORER_URL: undefined, MASTERS_DISABLED: 'prompting', NODE_ENV: 'production' }, async () => {
    const s = await client.scorerStatus();
    assert.equal(s.available.prompting, false);
    assert.equal(Object.values(s.available).filter(Boolean).length, 6);
  });
  await withEnv({ SCORER_MODE: 'local', SCORER_URL: undefined, MASTERS_DISABLED: '', NODE_ENV: 'development' }, async () => {
    const s = await client.scorerStatus();
    assert.equal(s.mode, 'local');
    assert.equal(s.available['qa-testing'], true);
  });
});

test('scoreSubmission never throws, even for garbage input', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  const r = await client.scoreSubmission({ masterId: 'not-a-master', brief: null, content: 'x' });
  assert.equal(r.score, 0);
  assert.ok(r.error);
  const r2 = await client.scoreSubmission({ masterId: 'prompting', brief: null, content: 42 });
  assert.ok(r2.error);
});

test('a real server-safe scoring runs in the sandbox child from the API client', async () => {
  const client = await tsImport(CLIENT, import.meta.url);
  await withEnv({ SCORER_MODE: undefined, SCORER_URL: undefined, MASTERS_DISABLED: undefined }, async () => {
    const r = await client.scoreSubmission({ masterId: 'prompting', brief: null, content: '# Role\nYou are a support triage assistant.' });
    assert.equal(r.error, undefined, r.error);
    assert.ok(r.total > 0);
    assert.ok(r.score < 100);
  });
});

test('remote mode: worker-only master scored by the worker over HMAC; PDF rendered by the worker', async (t) => {
  const { resolveChrome } = await import('../src/chrome.mjs');
  const chrome = resolveChrome();
  if (!chrome) return t.skip('no Chromium on this machine');
  const { createScorerServer } = await import('../src/server.mjs');
  const crypto = await import('node:crypto');
  const fs = await import('node:fs');
  const secret = crypto.randomBytes(32).toString('hex');
  let scored = 0;
  const server = createScorerServer({ secret, chromePath: chrome, disabled: new Set() });
  server.on('request', (req) => { if (req.url === '/score') scored++; });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const client = await tsImport(CLIENT, import.meta.url);
    await withEnv({ SCORER_MODE: undefined, SCORER_URL: `127.0.0.1:${server.address().port}`, SCORER_SECRET: secret, MASTERS_DISABLED: '' }, async () => {
      const s = await client.scorerStatus();
      assert.equal(s.mode, 'remote');
      assert.equal(s.chromium, true);
      assert.equal(s.available.design, true);
      const html = fs.readFileSync(path.resolve(HERE, '..', '..', '..', 'tools', 'master-data', 'masters', 'design', 'samples', 'strong.html'), 'utf8');
      const r = await client.scoreSubmission({ masterId: 'design', brief: { id: 'bakery', set: 'practice', title: 'Bakery', text: '' }, content: html });
      assert.equal(r.error, undefined, r.error);
      // the shipped strong sample is capped by the fairness gate-original (it IS a reference); the 16 design checks must
      // still all be there and pass
      assert.ok(r.checks.filter((c) => !c.id.startsWith('gate-')).length === 16 && r.checks.filter((c) => !c.id.startsWith('gate-')).every((c) => c.pass), JSON.stringify(r.checks.filter((c) => !c.pass).map((c) => c.id)));
      assert.equal(scored, 1, 'the worker scored it');
      const pdf = await client.renderPdf('<!doctype html><html><body><h1>Hello</h1><p>' + 'x '.repeat(500) + '</p></body></html>');
      assert.ok(pdf && pdf.length > 1024 && pdf.subarray(0, 5).toString('latin1') === '%PDF-');
    });
    await withEnv({ SCORER_MODE: undefined, SCORER_URL: `127.0.0.1:${server.address().port}`, SCORER_SECRET: 'w'.repeat(64), MASTERS_DISABLED: '' }, async () => {
      const r = await client.scoreSubmission({ masterId: 'design', brief: null, content: '<html></html>' });
      assert.match(r.error, /HTTP 401/, 'a wrong secret is rejected by the worker');
    });
  } finally { server.close(); }
});
