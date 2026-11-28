// Acceptance (3): HMAC. Bad signature, timestamp skew over 5 min, and replay all get 401; a valid request passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createScorerServer } from '../src/server.mjs';
import { signedHeaders, sign } from '../src/hmac.mjs';

const SECRET = crypto.randomBytes(32).toString('hex');
const calls = [];
const stubScore = async (p) => { calls.push(p); return { score: 50, taught: 50, heldOut: 50, passed: 1, total: 2, checks: [{ id: 'a', group: 'taught', label: 'A', pass: true, detail: '' }, { id: 'b', group: 'held-out', label: 'B', pass: false, detail: '' }], ms: 1 }; };

async function withServer(fn, cfg = {}) {
  const server = createScorerServer({ secret: SECRET, chromePath: null, disabled: new Set(['qa-testing']), score: stubScore, ...cfg });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}
const post = (base, path, body, headers) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });

test('the server refuses to start without a strong secret', () => {
  assert.throws(() => createScorerServer({ secret: '', chromePath: null }), /SCORER_SECRET/);
  assert.throws(() => createScorerServer({ secret: 'short', chromePath: null }), /SCORER_SECRET/);
});

test('valid signature is accepted and the request reaches the scorer', async () => {
  await withServer(async (base) => {
    const body = JSON.stringify({ masterId: 'prompting', brief: { id: 'support-triage' }, content: 'x' });
    const res = await post(base, '/score', body, signedHeaders(SECRET, 'POST', '/score', body));
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.score, 50);
    assert.equal(calls.at(-1).masterId, 'prompting');
  });
});

test('missing, bad, wrong-path and wrong-secret signatures get 401', async () => {
  await withServer(async (base) => {
    const body = JSON.stringify({ masterId: 'prompting', brief: null, content: 'x' });
    const n = calls.length;
    assert.equal((await post(base, '/score', body, {})).status, 401);
    const h = signedHeaders(SECRET, 'POST', '/score', body);
    assert.equal((await post(base, '/score', body, { ...h, 'x-hue-signature': '0'.repeat(64) })).status, 401);
    assert.equal((await post(base, '/score', body + ' ', h)).status, 401, 'body changed after signing');
    assert.equal((await post(base, '/pdf', body, signedHeaders(SECRET, 'POST', '/score', body))).status, 401, 'signature for another path');
    assert.equal((await post(base, '/score', body, signedHeaders('x'.repeat(64), 'POST', '/score', body))).status, 401, 'other secret');
    assert.equal(calls.length, n, 'the scorer was never called');
  });
});

test('timestamp skew over 5 minutes gets 401 (both directions); 4 minutes passes', async () => {
  await withServer(async (base) => {
    const body = JSON.stringify({ masterId: 'prompting', brief: null, content: 'x' });
    for (const off of [-5 * 60_000 - 2000, 5 * 60_000 + 2000]) {
      const ts = Date.now() + off;
      const res = await post(base, '/score', body, { 'x-hue-timestamp': String(ts), 'x-hue-signature': sign(SECRET, ts, 'POST', '/score', body) });
      assert.equal(res.status, 401, `offset ${off}`);
    }
    const ts = Date.now() - 4 * 60_000;
    const ok = await post(base, '/score', body, { 'x-hue-timestamp': String(ts), 'x-hue-signature': sign(SECRET, ts, 'POST', '/score', body) });
    assert.equal(ok.status, 200);
  });
});

test('a replayed request gets 401', async () => {
  await withServer(async (base) => {
    const body = JSON.stringify({ masterId: 'prompting', brief: null, content: 'y' });
    const h = signedHeaders(SECRET, 'POST', '/score', body);
    assert.equal((await post(base, '/score', body, h)).status, 200);
    assert.equal((await post(base, '/score', body, h)).status, 401);
  });
});

test('disabled and browser masters are refused without running a checker', async () => {
  await withServer(async (base) => {
    const n = calls.length;
    for (const masterId of ['qa-testing', 'design']) {
      const body = JSON.stringify({ masterId, brief: null, content: 'x' });
      const j = await (await post(base, '/score', body, signedHeaders(SECRET, 'POST', '/score', body))).json();
      assert.ok(j.error, masterId);
    }
    assert.equal(calls.length, n);
  });
});

test('/health is public and reports availability; unknown routes 404', async () => {
  await withServer(async (base) => {
    const j = await (await fetch(base + '/health')).json();
    assert.equal(j.chromium, false);
    assert.equal(j.available.prompting, true);
    assert.equal(j.available.design, false);
    assert.equal(j.available['qa-testing'], false);
    assert.equal((await fetch(base + '/nope')).status, 404);
  });
});
