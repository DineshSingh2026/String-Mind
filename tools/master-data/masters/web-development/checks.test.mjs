import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile, parseBundle, config } from './checks.mjs';
import { LABELS } from './labels.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);
const tempDirs = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('hm-webdev-')).length;
const STRONG = fs.readFileSync(sample('strong.site'), 'utf8').replace(/\r\n/g, '\n');

/** Score a modified copy of the strong sample and return the ids of the checks that now fail. */
async function failuresAfter(edits) {
  let text = STRONG;
  for (const [from, to] of edits) {
    assert.ok(text.includes(from), `fixture text not found: ${from}`);
    text = text.replace(from, () => to);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webdev-test-'));
  const file = path.join(dir, 'mutated.site');
  try {
    fs.writeFileSync(file, text);
    const r = await scoreFile(file, { briefId: 'web-repair' });
    return r.checks.filter((c) => !c.pass).map((c) => c.id).sort();
  } finally { fs.unlinkSync(file); fs.rmdirSync(dir); }
}

test('weak sample scores at most 50% and strong at least 85%, within 30 s, leaving no temp folders', async () => {
  const before = tempDirs();
  const weak = await scoreFile(sample('weak.site'));
  const strong = await scoreFile(sample('strong.site'));
  console.log(`weak ${weak.score}% (${weak.ms} ms) strong ${strong.score}% (${strong.ms} ms)`);
  assert.ok(weak.score <= 50, `weak ${weak.score}`);
  assert.ok(strong.score >= 85, `strong ${strong.score}`);
  assert.ok(weak.ms < 30000 && strong.ms < 30000);
  assert.equal(strong.briefId, 'web-repair');
  assert.equal(tempDirs(), before);
});

test('contract: 20+ checks, 25%+ held-out, ids match config, 9+ briefs in three sets', async () => {
  const r = await scoreFile(sample('strong.site'));
  assert.ok(r.total >= 20);
  const held = r.checks.filter((c) => c.group === 'held-out');
  assert.ok(held.length / r.total >= 0.25);
  assert.deepEqual(r.checks.map((c) => c.id), [...config.checks.taught, ...config.checks.heldOut]);
  assert.deepEqual(Object.keys(LABELS).sort(), r.checks.map((c) => c.id).sort());
  for (const [set, n] of [['test', 3], ['test2', 3], ['practice', 3]]) assert.ok(config.briefs.filter((b) => b.set === set).length >= n, set);
  for (const b of config.briefs) {
    assert.ok(b.text.startsWith(`Build me the best website for my project ${b.project}.`), b.id);
    for (const m of b.must) assert.ok(b.text.includes(m), `${b.id}: ${m}`);
  }
});

test('deterministic', async () => {
  const a = await scoreFile(sample('weak.site')); const b = await scoreFile(sample('weak.site'));
  assert.deepEqual(a.checks.map((c) => [c.id, c.pass]), b.checks.map((c) => [c.id, c.pass]));
});

test('bundle parser rejects unsafe, duplicate and unterminated blocks', () => {
  const block = (n) => `=== PAGE: ${n} ===\nx\n=== END PAGE ===\n`;
  for (const bad of ['../evil.html', '/abs.html', 'C:/x.html', 'a\\b.html', 'a/../../b.html', 'run.exe', 'con.html']) {
    const r = parseBundle(block(bad));
    assert.equal(r.files.size, 0, bad);
    assert.equal(r.problems.length, 1, bad);
  }
  assert.match(parseBundle(block('a.html') + block('A.html')).problems[0], /duplicate/);
  assert.match(parseBundle('=== PAGE: a.html ===\nx').problems[0], /no END PAGE/);
  assert.match(parseBundle('```\n' + block('a.html')).problems[0], /outside/);
});

test('a single HTML page that is not a bundle fails every check', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webdev-test-'));
  const file = path.join(dir, 'plain.site');
  try {
    fs.writeFileSync(file, '<!doctype html><title>x</title>');
    const r = await scoreFile(file, { briefId: 'web-repair' });
    assert.equal(r.passed, 0);
  } finally { fs.unlinkSync(file); fs.rmdirSync(dir); }
});

test('targeted fault: menu button that does not update aria-expanded', async () => {
  assert.deepEqual(await failuresAfter([["button.setAttribute('aria-expanded', String(open)); ", '']]), ['mobile-nav']);
});

test('targeted fault: form posts to a missing endpoint', async () => {
  const failed = await failuresAfter([['    status.textContent = \'Your enquiry', "    fetch('send', { method: 'POST' });\n    status.textContent = 'Your enquiry"]]);
  assert.ok(failed.includes('form-success'), failed.join());
});

test('targeted fault: errors shown by colour only', async () => {
  assert.deepEqual(await failuresAfter([["field.setAttribute('aria-invalid', String(!ok));", ''], ['error.hidden = ok;', '']]), ['form-errors']);
});

test('targeted faults: sitemap, broken link, invented number, overflow, motion', async () => {
  const failed = await failuresAfter([
    ['  <url><loc>https://spokeandspanner.example/about.html</loc></url>\n', ''],
    ['<li><a href="services.html">Prices</a></li>\n<li><a href="contact.html">Book a repair</a></li>\n</footer>'.split('\n')[0], '<li><a href="services.html">Prices</a></li>'],
    ['<p>We could not find that page.</p>', '<p>We could not find that page. <a href="gone.html">Old page</a>. Rated by 900 riders.</p>'],
    ['.wheel { width: 8rem;', '.wheel { min-width: 40rem;'],
    ['*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }', ''],
  ]);
  assert.deepEqual(failed, ['links-resolve', 'no-invented-numbers', 'reduced-motion', 'reflow-360', 'sitemap-exact']);
});
