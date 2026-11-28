// Acceptance (4): /pdf renders a fixture HTML to a PDF over 1 KB with JavaScript disabled.
// JS check: the fixture's <script> would append 300 paragraphs (several A4 pages). With JS off the PDF has 1 page.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScorerServer } from '../src/server.mjs';
import { signedHeaders } from '../src/hmac.mjs';
import { resolveChrome } from '../src/chrome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const chrome = resolveChrome();
const pageCount = (buf) => { const m = [...buf.toString('latin1').matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)]; return m.length ? Math.max(...m.map((x) => Number(x[1]))) : -1; };

test('/pdf renders the fixture with JS disabled', { skip: chrome ? false : 'no Chromium on this machine' }, async () => {
  const SECRET = crypto.randomBytes(32).toString('hex');
  const server = createScorerServer({ secret: SECRET, chromePath: chrome });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const html = fs.readFileSync(path.join(HERE, 'fixtures', 'pdf-fixture.html'), 'utf8');
    const body = JSON.stringify({ html });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/pdf`, { method: 'POST', headers: { 'content-type': 'application/json', ...signedHeaders(SECRET, 'POST', '/pdf', body) }, body });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/pdf/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(buf.length > 1024, `pdf is ${buf.length} bytes`);
    assert.equal(pageCount(buf), 1, 'the script did not run (it would have produced several pages)');
  } finally { server.close(); }
});
